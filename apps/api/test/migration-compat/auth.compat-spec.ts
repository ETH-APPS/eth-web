import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { GoogleTokenVerifier } from '../../src/auth/google-token-verifier.js';
import { hashPassword } from '../../src/auth/password.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { configureLogging } from '../../src/logging/configure-logging.js';

type Tokens = {
  accessToken: string;
  refreshToken: string;
  user: { id: string };
};
type Receipt = {
  legacy: Tokens;
  independent: Tokens;
  candidate?: Tokens;
  familyId?: string;
};
const email = 'auth-compat@example.test';
const password = 'synthetic-auth-compat-password';
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

it('preserves old and candidate auth data across migration and previous-application reads/writes', async () => {
  const {
    COMPAT_PHASE: phase,
    COMPAT_DB_ID: identity,
    COMPAT_RECEIPT: receipt,
    DATABASE_URL: url,
  } = process.env;
  if (
    !['baseline-write', 'candidate-write', 'baseline-return'].includes(
      phase ?? '',
    ) ||
    !identity ||
    !/^\d+:\d+$/.test(identity) ||
    !receipt ||
    !url ||
    !/^postgresql:\/\/compat_fixture:[a-f0-9-]+@127\.0\.0\.1:[1-9]\d*\/migration_compat_test$/.test(
      url,
    )
  )
    throw new Error('Start the auth scenario on a verified migration fixture');

  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(GoogleTokenVerifier)
    .useValue({
      verify: () => {
        throw new Error('Unexpected Google call');
      },
    })
    .compile();
  const app = module.createNestApplication();
  try {
    await configureLogging(app);
    await app.listen(0, '127.0.0.1');
    const db = app.get(PrismaService);
    const [actual] = await db.$queryRaw<{ identity: string }[]>`
      SELECT system_identifier::text || ':' || oid::text AS identity
      FROM pg_control_system(), pg_database WHERE datname = current_database()`;
    expect(actual.identity).toBe(identity);
    const http = request(await app.getUrl());
    const login = async () => {
      const response = await http
        .post('/auth/login')
        .send({ email, password })
        .expect(200);
      return response.body.data as Tokens;
    };
    if (phase === 'baseline-write') {
      await db.user.create({
        data: {
          email,
          firstName: 'Fixture',
          passwordHash: await hashPassword(password),
        },
      });
      await writeFile(
        receipt,
        JSON.stringify({
          legacy: await login(),
          independent: await login(),
        } satisfies Receipt),
        { mode: 0o600 },
      );
      return;
    }

    const prior: Receipt = JSON.parse(await readFile(receipt, 'utf8'));
    await http
      .get('/auth/me')
      .set('Authorization', `Bearer ${prior.legacy.accessToken}`)
      .expect(200);
    if (phase === 'candidate-write') {
      const rotated = await http
        .post('/auth/refresh')
        .send({ refreshToken: prior.legacy.refreshToken })
        .expect(200);
      const child = rotated.body.data as Tokens;
      const [legacy] = await db.$queryRaw<{ id: string; familyId: string }[]>`
        SELECT id, "familyId" FROM "RefreshSession" WHERE "tokenHash" = ${hash(prior.legacy.refreshToken)}`;
      expect(legacy.familyId).toBe(legacy.id);
      await http
        .post('/auth/refresh')
        .send({ refreshToken: prior.legacy.refreshToken })
        .expect(401);
      await http
        .post('/auth/refresh')
        .send({ refreshToken: child.refreshToken })
        .expect(401);
      const candidate = await login();
      const [row] = await db.$queryRaw<{ familyId: string }[]>`
        SELECT "familyId" FROM "RefreshSession" WHERE "tokenHash" = ${hash(candidate.refreshToken)}`;
      expect(row.familyId).toEqual(expect.any(String));
      const [buckets] = await db.$queryRaw<
        { count: number }[]
      >`SELECT COUNT(*)::integer AS count FROM "AuthRateLimit"`;
      expect(buckets.count).toBeGreaterThan(0);
      await writeFile(
        receipt,
        JSON.stringify({
          ...prior,
          candidate,
          familyId: row.familyId,
        } satisfies Receipt),
        { mode: 0o600 },
      );
    } else {
      if (!prior.candidate || !prior.familyId)
        throw new Error('Candidate receipt is missing');
      await http
        .get('/auth/me')
        .set('Authorization', `Bearer ${prior.candidate.accessToken}`)
        .expect(200);
      await http
        .post('/auth/refresh')
        .send({ refreshToken: prior.independent.refreshToken })
        .expect(200);
      const rotated = await http
        .post('/auth/refresh')
        .send({ refreshToken: prior.candidate.refreshToken })
        .expect(200);
      const child = rotated.body.data as Tokens;
      // The old client preserves candidate rows but cannot propagate family IDs.
      const rows = await db.$queryRaw<
        { tokenHash: string; familyId: string | null }[]
      >`
        SELECT "tokenHash", "familyId" FROM "RefreshSession" WHERE "userId" = ${prior.candidate.user.id}::uuid`;
      expect(
        rows.find(
          (row) => row.tokenHash === hash(prior.candidate!.refreshToken),
        )?.familyId,
      ).toBe(prior.familyId);
      expect(
        rows.find((row) => row.tokenHash === hash(child.refreshToken))
          ?.familyId,
      ).toBeNull();
      await http
        .post('/auth/logout')
        .send({ refreshToken: child.refreshToken })
        .expect(204);
      await http
        .post('/auth/refresh')
        .send({ refreshToken: child.refreshToken })
        .expect(401);
      await login();
      const [buckets] = await db.$queryRaw<
        { count: number }[]
      >`SELECT COUNT(*)::integer AS count FROM "AuthRateLimit"`;
      expect(buckets.count).toBeGreaterThan(0);
    }
  } finally {
    await app.close();
  }
});
