import { createHash, randomUUID } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { GoogleTokenVerifier } from '../src/auth/google-token-verifier.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

type Tokens = {
  accessToken: string;
  refreshToken: string;
  user: { id: string };
};
const password = 'auth-security-fixture-password';
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('Auth session protection', () => {
  let app: NestExpressApplication;
  let replica: NestExpressApplication;
  let prisma: PrismaService;
  let passwordHash: string;
  const userIds: string[] = [];

  async function application(trustedProxy = false) {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleTokenVerifier)
      .useValue({
        verify: () => {
          throw new UnauthorizedException('Invalid Google ID token');
        },
      })
      .compile();
    const instance = module.createNestApplication<NestExpressApplication>();
    // Only this fixture trusts loopback, to exercise multiple client addresses.
    if (trustedProxy) instance.set('trust proxy', 'loopback');
    await configureLogging(instance);
    setupApiDocs(instance);
    await instance.listen(0, '127.0.0.1');
    return instance;
  }

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url || !new URL(url).pathname.endsWith('_test'))
      throw new Error('Requires a disposable *_test database');
    app = await application();
    replica = await application(true);
    prisma = app.get(PrismaService);
    passwordHash = await hashPassword(password);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.authRateLimit.deleteMany();
      await prisma.refreshSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await replica?.close();
    await app?.close();
  });

  async function account() {
    const user = await prisma.user.create({
      data: {
        email: `auth-security-${randomUUID()}@example.test`,
        firstName: 'Fixture',
        passwordHash,
      },
    });
    userIds.push(user.id);
    return user;
  }

  async function login(email: string): Promise<Tokens> {
    const result = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return result.body.data as Tokens;
  }

  async function refresh(token: string): Promise<Tokens> {
    const result = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: token })
      .expect(200);
    return result.body.data as Tokens;
  }

  it('revokes every descendant on reuse without revoking other logins or accounts', async () => {
    const user = await account();
    const root = await login(user.email);
    const otherLogin = await login(user.email);
    const otherAccount = await login((await account()).email);
    const child = await refresh(root.refreshToken);
    const grandchild = await refresh(child.refreshToken);
    const records = await prisma.refreshSession.findMany({
      where: { userId: user.id },
    });
    const family = records.find(
      (record) => record.tokenHash === hash(root.refreshToken),
    )?.familyId;
    expect(family).toEqual(expect.any(String));
    expect(records.filter((record) => record.familyId === family)).toHaveLength(
      3,
    );
    expect(
      records.every(
        (record) =>
          ![
            root.refreshToken,
            child.refreshToken,
            grandchild.refreshToken,
          ].includes(record.tokenHash),
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: root.refreshToken })
      .expect(401)
      .expect(({ body, headers }) => {
        expect(body.request_id).toBe(headers['x-request-id']);
        expect(body.error).toEqual({
          code: 'UNAUTHORIZED',
          message: 'Invalid refresh token',
        });
      });
    expect(
      await prisma.refreshSession.count({
        where: { familyId: family, revokedAt: null },
      }),
    ).toBe(0);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: grandchild.refreshToken })
      .expect(401);
    await refresh(otherLogin.refreshToken);
    await refresh(otherAccount.refreshToken);
  });

  it('detects reuse even when the rotated ancestor has expired', async () => {
    const root = await login((await account()).email);
    const child = await refresh(root.refreshToken);
    await prisma.refreshSession.update({
      where: { tokenHash: hash(root.refreshToken) },
      data: { expiresAt: new Date(0) },
    });
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: root.refreshToken })
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: child.refreshToken })
      .expect(401);
  });

  it('serializes simultaneous refreshes across API instances and revokes the winning descendant', async () => {
    const root = await login((await account()).email);
    const results = await Promise.all(
      [app, replica].map((instance) =>
        request(instance.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: root.refreshToken }),
      ),
    );
    expect(
      results
        .map((result) => result.status)
        .sort((left, right) => left - right),
    ).toEqual([200, 401]);
    const winner = results.find((result) => result.status === 200)?.body
      .data as Tokens;
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: winner.refreshToken })
      .expect(401);
    expect(
      await prisma.refreshSession.count({
        where: { userId: root.user.id, revokedAt: null },
      }),
    ).toBe(0);
  });

  it('logs out the family using an already rotated token and keeps logout idempotent', async () => {
    const user = await account();
    const root = await login(user.email);
    const other = await login(user.email);
    const child = await refresh(root.refreshToken);
    for (let repeat = 0; repeat < 2; repeat++) {
      await request(app.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken: root.refreshToken })
        .expect(204);
    }
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: child.refreshToken })
      .expect(401);
    await refresh(other.refreshToken);
  });

  it('does not leave a live refresh token when logout races rotation', async () => {
    const root = await login((await account()).email);
    const [rotation, logout] = await Promise.all([
      request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: root.refreshToken }),
      request(replica.getHttpServer())
        .post('/auth/logout')
        .send({ refreshToken: root.refreshToken }),
    ]);
    expect(logout.status).toBe(204);
    expect([200, 401]).toContain(rotation.status);
    if (rotation.status === 200) {
      const child = rotation.body.data as Tokens;
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: child.refreshToken })
        .expect(401);
    }
    expect(
      await prisma.refreshSession.count({
        where: { userId: root.user.id, revokedAt: null },
      }),
    ).toBe(0);
  });

  it('rejects expired and unknown tokens without issuing sessions or affecting another login', async () => {
    const user = await account();
    const expired = await login(user.email);
    const valid = await login(user.email);
    await prisma.refreshSession.update({
      where: { tokenHash: hash(expired.refreshToken) },
      data: { expiresAt: new Date(0) },
    });
    for (const refreshToken of [expired.refreshToken, randomUUID()]) {
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken })
        .expect(401);
    }
    expect(
      await prisma.refreshSession.count({ where: { userId: user.id } }),
    ).toBe(2);
    await refresh(valid.refreshToken);
    await request(app.getHttpServer())
      .post('/auth/logout')
      .send({ refreshToken: randomUUID() })
      .expect(204);
  });

  it('adopts a legacy session into a family on rotation and detects its subsequent reuse', async () => {
    const root = await login((await account()).email);
    await prisma.refreshSession.update({
      where: { tokenHash: hash(root.refreshToken) },
      data: { familyId: null },
    });
    const child = await refresh(root.refreshToken);
    const legacy = await prisma.refreshSession.findUniqueOrThrow({
      where: { tokenHash: hash(root.refreshToken) },
    });
    expect(legacy.familyId).toBe(legacy.id);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: root.refreshToken })
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: child.refreshToken })
      .expect(401);
  });

  it('limits a normalized login email across client IPs and API instances', async () => {
    const user = await account();
    const initialSessions = await prisma.refreshSession.count({
      where: { userId: user.id },
    });
    for (let attempt = 0; attempt < 10; attempt++) {
      await request(replica.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', `192.0.2.${attempt + 1}`)
        .send({
          email: attempt % 2 ? user.email.toUpperCase() : user.email,
          password: 'wrong',
        })
        .expect(401);
    }
    const limited = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password })
      .expect(429);
    expect(limited.body.error).toEqual({
      code: 'AUTH_RATE_LIMITED',
      message: 'Too many authentication requests',
    });
    expect(limited.body.request_id).toBe(limited.headers['x-request-id']);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(limited.headers['retry-after'])).toBeLessThanOrEqual(900);
    expect(limited.headers['cache-control']).toBe('no-store');
    const docs = (
      await request(app.getHttpServer()).get('/docs-json').expect(200)
    ).body;
    const documented = docs.paths['/auth/login'].post.responses['429'];
    expect(
      documented.content['application/json'].examples.rateLimited.value.error,
    ).toEqual(limited.body.error);
    expect(documented.headers['Retry-After'].schema).toMatchObject({
      type: 'integer',
      minimum: 1,
    });
    expect(
      await prisma.refreshSession.count({ where: { userId: user.id } }),
    ).toBe(initialSessions);
    await login((await account()).email);
    const buckets = await prisma.authRateLimit.findMany();
    expect(buckets.every((bucket) => /^[a-f0-9]{64}$/.test(bucket.key))).toBe(
      true,
    );
    expect(JSON.stringify(buckets)).not.toContain(user.email);
  });

  it('atomically enforces the account budget under concurrent requests', async () => {
    const email = (await account()).email;
    const responses = await Promise.all(
      Array.from({ length: 14 }, (_, index) =>
        request((index % 2 ? app : replica).getHttpServer())
          .post('/auth/login')
          .send({ email, password: 'wrong' }),
      ),
    );
    expect(
      responses.filter((response) => response.status === 401),
    ).toHaveLength(10);
    expect(
      responses.filter((response) => response.status === 429),
    ).toHaveLength(4);
  });

  it('limits login by IP across different accounts and ignores spoofed forwarding headers', async () => {
    for (let attempt = 0; attempt < 60; attempt++) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', `192.0.2.${attempt + 1}`)
        .set('CF-Connecting-IP', `198.51.100.${attempt + 1}`)
        .set('X-Real-IP', `203.0.113.${attempt + 1}`)
        .send({ email: `missing-${attempt}@example.test`, password: 'wrong' })
        .expect(401);
    }
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '192.0.2.200')
      .send({ email: 'another@example.test', password: 'wrong' })
      .expect(429);
    // The test replica explicitly trusts loopback; a different client still works.
    await request(replica.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '192.0.2.201')
      .send({ email: 'another@example.test', password: 'wrong' })
      .expect(401);
  });

  it.each([
    ['/auth/register', 20],
    ['/auth/google', 30],
    ['/auth/google/link', 10],
    ['/auth/refresh', 120],
    ['/auth/logout', 120],
  ])(
    'protects %s before validation and keeps other endpoints independent',
    async (path, limit) => {
      const responses = await Promise.all(
        Array.from({ length: limit + 1 }, () =>
          request(app.getHttpServer()).post(path).send({}),
        ),
      );
      expect(
        responses.filter((response) => response.status === 429),
      ).toHaveLength(1);
      expect(
        responses.every((response) =>
          [400, 401, 429].includes(response.status),
        ),
      ).toBe(true);
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({})
        .expect(400);
      await request(app.getHttpServer()).get('/auth/me').expect(401);
    },
  );

  it('accepts requests after the window expires without extending the block on retries', async () => {
    const email = (await account()).email;
    for (let attempt = 0; attempt < 10; attempt++) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'wrong' })
        .expect(401);
    }
    const before = await prisma.authRateLimit.findMany({
      orderBy: { key: 'asc' },
    });
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(429);
    const after = await prisma.authRateLimit.findMany({
      orderBy: { key: 'asc' },
    });
    expect(after.map((bucket) => bucket.resetAt)).toEqual(
      before.map((bucket) => bucket.resetAt),
    );
    await prisma.authRateLimit.updateMany({ data: { resetAt: new Date(0) } });
    await login(email);
    expect(
      (await prisma.authRateLimit.findMany()).every(
        (bucket) => bucket.attempts === 1,
      ),
    ).toBe(true);
  });

  it('documents 429 and Retry-After on every protected auth endpoint', async () => {
    const result = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    for (const path of [
      '/auth/register',
      '/auth/login',
      '/auth/google',
      '/auth/google/link',
      '/auth/refresh',
      '/auth/logout',
    ]) {
      expect(
        result.body.paths[path].post.responses['429'].headers['Retry-After']
          .schema,
      ).toMatchObject({ type: 'integer', minimum: 1 });
    }
  });
});
