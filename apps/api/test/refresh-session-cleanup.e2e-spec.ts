import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import {
  RefreshSessionCleanup,
  refreshCleanupPageSize,
} from '../src/auth/refresh-session-cleanup.js';
import { lockRefreshFamily } from '../src/auth/refresh-session-lock.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';

const DAY = 86_400_000;
const now = new Date();
const cutoff = now.getTime() - 30 * DAY;
const password = 'synthetic-cleanup-test-password';
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('RefreshSession family cleanup', () => {
  let app: INestApplication;
  let db: PrismaService;
  let replicaDb: PrismaService;
  let cleanup: RefreshSessionCleanup;
  let replica: RefreshSessionCleanup;
  let account: { id: string; email: string };
  let passwordHash: string;

  beforeAll(async () => {
    if (
      !new URL(process.env.DATABASE_URL ?? 'about:blank').pathname.endsWith(
        '_test',
      )
    )
      throw new Error('Requires a disposable *_test database');
    vi.stubEnv('AUTH_REFRESH_CLEANUP_ENABLED', 'false');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await configureLogging(app);
    await app.init();
    db = app.get(PrismaService);
    cleanup = app.get(RefreshSessionCleanup);
    replicaDb = new PrismaService();
    await replicaDb.$connect();
    passwordHash = await hashPassword(password);
  });

  beforeEach(async () => {
    replica = new RefreshSessionCleanup(replicaDb);
    account = await db.user.create({
      data: {
        email: `${randomUUID()}@example.test`,
        firstName: 'Fixture',
        passwordHash,
      },
    });
  });

  afterEach(async () => {
    await replica?.onModuleDestroy();
    if (!account) return;
    await db.refreshSession.deleteMany({ where: { userId: account.id } });
    await db.user.delete({ where: { id: account.id } });
  });

  afterAll(async () => {
    try {
      await replicaDb?.$disconnect();
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  const post = (action: string, data: object) =>
    request(app.getHttpServer()).post(`/auth/${action}`).send(data);
  const login = async () =>
    (await post('login', { email: account.email, password }).expect(200)).body
      .data.refreshToken as string;
  const refresh = (refreshToken: string, status = 200) =>
    post('refresh', { refreshToken }).expect(status);
  const logout = (refreshToken: string) =>
    post('logout', { refreshToken }).expect(204);
  const byToken = (token: string) =>
    db.refreshSession.findUniqueOrThrow({ where: { tokenHash: hash(token) } });
  const members = (familyId: string) =>
    db.refreshSession.findMany({
      where: { OR: [{ familyId }, { id: familyId, familyId: null }] },
      orderBy: { id: 'asc' },
    });

  async function seed(
    expiresAt: number,
    familyId: string | null = randomUUID(),
    revoked = false,
  ) {
    const token = randomUUID();
    const row = await db.refreshSession.create({
      data: {
        userId: account.id,
        familyId,
        tokenHash: hash(token),
        expiresAt: new Date(expiresAt),
        revokedAt: revoked ? now : null,
      },
    });
    return { ...row, token, family: familyId ?? row.id };
  }

  it('deletes entire families at or before the cutoff, but retains later expiry and revoked-only families', async () => {
    const old = await seed(cutoff - 2);
    await seed(cutoff - 1, old.family, true);
    const exact = await seed(cutoff, null);
    const recent = await seed(cutoff - 1);
    await seed(cutoff + 1, recent.family, true);
    const revoked = await seed(now.getTime() + DAY, null, true);
    expect(await replica.tick(now)).toEqual({ families: 2, rows: 3 });
    expect(await members(old.family)).toEqual([]);
    expect(await members(exact.family)).toEqual([]);
    expect(await members(recent.family)).toHaveLength(2);
    expect(await members(revoked.family)).toHaveLength(1);
    await refresh(exact.token, 401);
    await logout(exact.token);
    expect(await replica.tick(now)).toEqual({ families: 0, rows: 0 });
  });

  it.each([false, true])(
    'preserves replay and login isolation (expired ancestor: %s)',
    async (expired) => {
      const root = await login();
      const independent = await login();
      const descendant = (await refresh(root)).body.data.refreshToken as string;
      const rootRow = await byToken(root);
      if (expired)
        await db.refreshSession.update({
          where: { id: rootRow.id },
          data: { expiresAt: new Date(cutoff - 1) },
        });
      await replica.tick(now);
      expect(await members(rootRow.familyId!)).toHaveLength(2);
      await refresh(root, 401);
      expect((await byToken(descendant)).revokedAt).not.toBeNull();
      await refresh(descendant, 401);
      await logout(root);
      await refresh(independent);
    },
  );

  it('treats a null legacy root and its adopted descendants as one family', async () => {
    const legacy = await login();
    const root = await byToken(legacy);
    await db.refreshSession.update({
      where: { id: root.id },
      data: { familyId: null },
    });
    const descendant = (await refresh(legacy)).body.data.refreshToken as string;
    expect((await byToken(descendant)).familyId).toBe(root.id);
    expect((await byToken(legacy)).familyId).toBe(root.id);
    // Also cover a mixed legacy row: descendants refer to the root id, not a separate family.
    await db.refreshSession.update({
      where: { id: root.id },
      data: { familyId: null, expiresAt: new Date(cutoff - 1) },
    });
    expect(await replica.tick(now)).toEqual({ families: 0, rows: 0 });
    expect(await members(root.id)).toHaveLength(2);
    await logout(legacy);
    await refresh(descendant, 401);
    await db.refreshSession.updateMany({
      where: { familyId: root.id },
      data: { expiresAt: new Date(cutoff) },
    });
    expect(await replica.tick(now)).toEqual({ families: 1, rows: 2 });
  });

  async function waitForWaiters(holder: number, expected: number) {
    const deadline = performance.now() + 3500;
    while (performance.now() < deadline) {
      const [result] = await replicaDb.$queryRaw<{ count: number }[]>`
        SELECT count(*)::int FROM pg_stat_activity a
        WHERE a.datname = current_database() AND a.wait_event = 'advisory'
          AND (SELECT count(*) FROM pg_locks l WHERE l.pid = a.pid AND NOT l.granted AND l.locktype = 'advisory') = 1
          AND (${holder} = ANY(pg_blocking_pids(a.pid)) OR EXISTS (
            SELECT 1 FROM unnest(pg_blocking_pids(a.pid)) AS b(pid) WHERE ${holder} = ANY(pg_blocking_pids(b.pid))
          ))`;
      if (result.count === expected) return;
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    throw new Error(`Expected ${expected} advisory-lock waiters`);
  }

  it.each(['refresh', 'reuse', 'logout'] as const)(
    'rechecks after a queued %s changes the candidate under the lock',
    async (action) => {
      const root = await seed(cutoff - 2, undefined, action === 'reuse');
      const child =
        action === 'reuse' ? await seed(cutoff - 1, root.family) : undefined;
      const other = await login();
      const pending: Promise<unknown>[] = [];
      try {
        await db.$transaction(
          async (tx) => {
            await lockRefreshFamily(tx, root.family);
            const [{ pid }] = await tx.$queryRaw<
              { pid: number }[]
            >`SELECT pg_backend_pid() AS pid`;
            // For rotation, candidate selection still sees the old committed expiry.
            // The queued refresh will see the future expiry and rotate successfully.
            if (action === 'refresh')
              await tx.refreshSession.update({
                where: { id: root.id },
                data: { expiresAt: new Date(now.getTime() + DAY) },
              });
            pending.push(
              (action === 'logout'
                ? logout(root.token)
                : refresh(root.token, action === 'reuse' ? 401 : 200)
              ).then((response) => response),
            );
            await waitForWaiters(pid, 1);
            pending.push(replica.tick(now));
            await waitForWaiters(pid, 2);
          },
          { timeout: 10_000 },
        );
      } finally {
        const results = await Promise.allSettled(pending);
        expect(results[0]?.status).toBe('fulfilled');
        expect(results[1]).toEqual({
          status: 'fulfilled',
          value: { families: 0, rows: 0 },
        });
      }
      const family = await members(root.family);
      expect(family).toHaveLength(action === 'logout' ? 1 : 2);
      if (action === 'refresh') {
        expect(family.filter((row) => !row.revokedAt)).toHaveLength(1);
        await refresh(root.token, 401);
      } else if (child) await refresh(child.token, 401);
      expect((await members(root.family)).every((row) => row.revokedAt)).toBe(
        true,
      );
      await refresh(other);
    },
  );

  it('returns the existing refresh/logout outcomes when cleanup wins the lock', async () => {
    const root = await seed(cutoff - 1, undefined, true);
    const child = await seed(cutoff, root.family);
    const other = await login();
    const pending: Promise<unknown>[] = [];
    try {
      await db.$transaction(
        async (tx) => {
          await lockRefreshFamily(tx, root.family);
          const [{ pid }] = await tx.$queryRaw<
            { pid: number }[]
          >`SELECT pg_backend_pid() AS pid`;
          pending.push(replica.tick(now));
          await waitForWaiters(pid, 1);
          pending.push(refresh(root.token, 401).then((response) => response));
          await waitForWaiters(pid, 2);
        },
        { timeout: 10_000 },
      );
    } finally {
      const [deleted, refreshed] = await Promise.all(pending);
      expect(deleted).toEqual({ families: 1, rows: 2 });
      expect(refreshed).toMatchObject({ status: 401 });
    }
    expect(await members(root.family)).toHaveLength(0);
    await logout(child.token);
    await refresh(other);
  });

  it('bounds a page, progresses beyond retained ancestors, and serializes two runners', async () => {
    const retained = await seed(now.getTime() + DAY);
    await db.refreshSession.createMany({
      data: Array.from({ length: refreshCleanupPageSize }, () => ({
        userId: account.id,
        familyId: retained.family,
        expiresAt: new Date(cutoff - 2),
        tokenHash: hash(randomUUID()),
        revokedAt: now,
      })),
    });
    const old = await seed(cutoff - 1);
    await seed(cutoff, old.family);
    expect(await replica.tick(now)).toEqual({ families: 0, rows: 0 });
    expect(await cleanup.tick(now)).toEqual({ families: 0, rows: 0 });
    const pending: Promise<unknown>[] = [];
    try {
      await db.$transaction(
        async (tx) => {
          await lockRefreshFamily(tx, old.family);
          const [{ pid }] = await tx.$queryRaw<
            { pid: number }[]
          >`SELECT pg_backend_pid() AS pid`;
          pending.push(replica.tick(now), cleanup.tick(now));
          await waitForWaiters(pid, 2);
          expect(await cleanup.tick(now)).toBeUndefined();
        },
        { timeout: 10_000 },
      );
    } finally {
      expect(await Promise.all(pending)).toEqual(
        expect.arrayContaining([
          { families: 1, rows: 2 },
          { families: 0, rows: 0 },
        ]),
      );
    }
    expect(await members(retained.family)).toHaveLength(
      refreshCleanupPageSize + 1,
    );
    expect(await members(old.family)).toHaveLength(0);
    expect(await cleanup.tick(now)).toEqual({ families: 0, rows: 0 });
    // Reset the application's cursor for subsequent test cases.
    expect(await cleanup.tick(now)).toEqual({ families: 0, rows: 0 });
  });

  it('rejects a failed family delete and rolls back every row in that family', async () => {
    const root = await seed(cutoff - 1);
    await seed(cutoff, root.family);
    await db.$executeRawUnsafe(
      `CREATE FUNCTION cleanup_fixture_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic delete failure'; END $$`,
    );
    try {
      await db.$executeRawUnsafe(
        `CREATE TRIGGER cleanup_fixture_fail AFTER DELETE ON "RefreshSession" FOR EACH STATEMENT EXECUTE FUNCTION cleanup_fixture_fail()`,
      );
      try {
        await expect(replica.tick(now)).rejects.toThrow(
          'synthetic delete failure',
        );
        expect(await members(root.family)).toHaveLength(2);
      } finally {
        await db.$executeRawUnsafe(
          'DROP TRIGGER cleanup_fixture_fail ON "RefreshSession"',
        );
      }
    } finally {
      await db.$executeRawUnsafe('DROP FUNCTION cleanup_fixture_fail()');
    }
    expect(await replica.tick(now)).toEqual({ families: 1, rows: 2 });
  });
});
