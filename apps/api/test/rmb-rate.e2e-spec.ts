import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';
import { RmbRateClock } from '../src/rmb-rate/rmb-rate-config.js';
import { RmbRateProvider } from '../src/rmb-rate/rmb-rate-provider.js';
import { RMB_RATE_SETTINGS_ID } from '../src/rmb-rate/rmb-rate.service.js';

describe('RMB rate API', () => {
  const sourceTime = new Date('2026-12-04T02:00:00Z');
  const clock = { now: vi.fn(() => sourceTime) };
  const fetchRate = vi.fn();
  const where = { id: RMB_RATE_SETTINGS_ID };
  const ids: string[] = [];
  const snapshots: string[] = [];
  let app: INestApplication<App>;
  let db: PrismaService;
  let cms: string;
  let staff: string;
  beforeAll(async () => {
    if (
      !new URL(process.env.DATABASE_URL ?? 'about:blank').pathname.endsWith(
        '_test',
      )
    )
      throw new Error('Requires a dedicated *_test database');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RmbRateClock)
      .useValue(clock)
      .overrideProvider(RmbRateProvider)
      .useValue({ fetchRate })
      .compile();
    app = module.createNestApplication();
    await configureLogging(app);
    setupApiDocs(app);
    await app.init();
    db = app.get(PrismaService);
    const password = 'test-password-123';
    const passwordHash = await hashPassword(password);
    for (const allowed of [true, false]) {
      const user = await db.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          firstName: 'Tester',
          role: 'STAFF',
          passwordHash,
          permissionGrants: allowed
            ? { create: { permission: 'CMS_ACCESS' } }
            : undefined,
        },
      });
      ids.push(user.id);
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      if (allowed) cms = response.body.data.accessToken as string;
      else staff = response.body.data.accessToken as string;
    }
  });

  afterAll(async () => {
    if (db) {
      await reset();
      await db.rmbRateSnapshot.deleteMany({ where: { id: { in: snapshots } } });
      await db.refreshSession.deleteMany({ where: { userId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app?.close();
  });

  async function reset() {
    await db.rmbRateSettings.update({
      where,
      data: {
        marginRupiah: 90,
        marginVersion: 1,
        marginUpdatedById: null,
        currentSnapshotId: null,
      },
    });
  }

  async function fixture() {
    const snapshot = await db.rmbRateSnapshot.create({
      data: {
        bankCode: 'bca',
        currency: 'CNH',
        rateType: 'tt-counter',
        sellRate: '2841.15',
        sourceFetchedAt: sourceTime,
        receivedAt: new Date('2026-12-04T02:00:02Z'),
      },
    });
    snapshots.push(snapshot.id);
    await db.rmbRateSettings.update({
      where,
      data: { currentSnapshotId: snapshot.id },
    });
    return snapshot;
  }

  const http = () => request(app.getHttpServer());
  const cmsGet = () =>
    http().get('/cms/rmb-rate').auth(cms, { type: 'bearer' });
  const patch = (body: object) =>
    http().patch('/cms/rmb-rate').auth(cms, { type: 'bearer' }).send(body);

  beforeEach(() => clock.now.mockReturnValue(new Date('2026-12-04T02:00:03Z')));
  afterEach(async () => {
    expect(fetchRate).not.toHaveBeenCalled();
    await reset();
  });

  it('returns the migration defaults and unavailable error without a source', async () => {
    const response = await cmsGet()
      .expect(200)
      .expect('cache-control', 'no-store');
    expect(response.body.data).toMatchObject({
      marginRupiah: 90,
      marginVersion: 1,
      marginUpdatedById: null,
      source: null,
      sourceStatus: 'UNAVAILABLE',
      effectiveRate: null,
      schedule: {
        timezone: 'Asia/Jakarta',
        weekdays: [1, 2, 3, 4, 5],
        times: ['09:00', '11:00', '14:00'],
      },
    });
    const result = await http()
      .get('/rmb-rate')
      .expect(503)
      .expect('cache-control', 'no-store');
    expect(result.body).toEqual({
      request_id: result.headers['x-request-id'],
      error: {
        code: 'RMB_RATE_UNAVAILABLE',
        message: 'RMB estimate rate is not available',
      },
    });
  });

  it('publishes a stable version and updates the estimate without refreshing the source', async () => {
    const snapshot = await fixture();
    const first = await http()
      .get('/rmb-rate')
      .expect(200)
      .expect('cache-control', 'no-store');
    expect(first.body.data).toEqual({
      bankCode: 'bca',
      currency: 'CNH',
      quoteCurrency: 'IDR',
      rateType: 'tt-counter',
      estimatedRate: '2931.15',
      adminFeeRmb: '50.00',
      sourceFetchedAt: sourceTime.toISOString(),
      validUntil: '2026-12-07T02:00:00.000Z',
      snapshotVersion: `${snapshot.id}:1`,
    });
    expect((await http().get('/rmb-rate').expect(200)).body.data).toEqual(
      first.body.data,
    );
    const changed = await patch({ marginRupiah: 100, expectedVersion: 1 })
      .expect(200)
      .expect('cache-control', 'no-store');
    expect(changed.body.data).toMatchObject({
      marginRupiah: 100,
      marginVersion: 2,
      marginUpdatedById: ids[0],
      effectiveRate: '2941.15',
      source: { sellRate: '2841.15', validUntil: first.body.data.validUntil },
    });
    expect((await cmsGet().expect(200)).body.data).toEqual(changed.body.data);
    expect((await http().get('/rmb-rate').expect(200)).body.data).toEqual({
      ...first.body.data,
      estimatedRate: '2941.15',
      snapshotVersion: `${snapshot.id}:2`,
    });
  });

  it('expires at exactly 72 hours while allowing CMS edits and expired preview', async () => {
    await fixture();
    clock.now.mockReturnValue(new Date('2026-12-07T01:59:59.999Z'));
    await http().get('/rmb-rate').expect(200);
    clock.now.mockReturnValue(new Date('2026-12-07T02:00:00.000Z'));
    const expired = await http().get('/rmb-rate').expect(503);
    expect(expired.body.error).toEqual({
      code: 'RMB_RATE_EXPIRED',
      message: 'RMB estimate rate has expired',
    });
    const result = await patch({ marginRupiah: 0, expectedVersion: 1 }).expect(
      200,
    );
    expect(result.body.data).toMatchObject({
      sourceStatus: 'EXPIRED',
      effectiveRate: '2841.15',
    });
    await http().get('/rmb-rate').expect(503);
  });

  it('checks authorization, DTO bounds/types, unknown fields, and concurrent changes', async () => {
    await http()
      .get('/cms/rmb-rate')
      .expect(401)
      .expect('cache-control', 'no-store');
    await http().patch('/cms/rmb-rate').expect(401);
    await http()
      .get('/cms/rmb-rate')
      .auth(staff, { type: 'bearer' })
      .expect(403);
    await http()
      .patch('/cms/rmb-rate')
      .auth(staff, { type: 'bearer' })
      .expect(403);
    for (const body of [
      { marginRupiah: '90' },
      { marginRupiah: 1.5 },
      { marginRupiah: -1 },
      { marginRupiah: 2_147_483_648 },
      { expectedVersion: 0 },
      { rate: 100 },
    ]) {
      const result = await patch({
        marginRupiah: 90,
        expectedVersion: 1,
        ...body,
      })
        .expect(400)
        .expect('cache-control', 'no-store');
      expect(result.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        fields: { [Object.keys(body)[0]]: expect.any(Array) },
      });
    }
    const both = await Promise.all([
      patch({ marginRupiah: 0, expectedVersion: 1 }),
      patch({ marginRupiah: 2_147_483_647, expectedVersion: 1 }),
    ]);
    expect(both.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)?.body.error.code).toBe(
      'RMB_MARGIN_VERSION_CONFLICT',
    );
    expect(
      (
        await patch({ marginRupiah: 1, expectedVersion: 2_147_483_648 }).expect(
          409,
        )
      ).body.error.code,
    ).toBe('RMB_MARGIN_VERSION_CONFLICT');
  });

  it('documents envelopes, security, request DTO and business errors in OpenAPI', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    expect(body.paths['/rmb-rate'].get).toMatchObject({
      responses: {
        200: {
          content: {
            'application/json': {
              schema: { required: ['request_id', 'data'] },
            },
          },
        },
        503: {},
      },
    });
    expect(body.paths['/rmb-rate'].get.security).toBeUndefined();
    expect(body.paths['/cms/rmb-rate'].get.security).toEqual([{ bearer: [] }]);
    expect(body.paths['/cms/rmb-rate'].patch).toMatchObject({
      security: [{ bearer: [] }],
      requestBody: { required: true },
      responses: { 200: {}, 400: {}, 401: {}, 403: {}, 409: {} },
    });
    expect(
      body.components.schemas.UpdateRmbRateDto.properties.marginRupiah,
    ).toMatchObject({ type: 'integer', minimum: 0, maximum: 2_147_483_647 });
  });
});
