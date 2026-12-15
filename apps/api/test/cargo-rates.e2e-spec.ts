import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';

describe('cargo shipping rate settings', () => {
  let app: INestApplication<App>;
  let db: PrismaService;
  let token: string;
  let userId: string;
  let staffToken: string;
  let staffId: string;

  beforeAll(async () => {
    if (
      !new URL(process.env.DATABASE_URL ?? 'about:blank').pathname.endsWith(
        '_test',
      )
    )
      throw new Error('Requires a dedicated *_test database');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await configureLogging(app);
    await app.init();
    db = app.get(PrismaService);
    const password = 'test-password-123';
    const user = await db.user.create({
      data: {
        email: `${randomUUID()}@example.test`,
        firstName: 'Cargo rate tester',
        role: 'STAFF',
        passwordHash: await hashPassword(password),
        permissionGrants: { create: { permission: 'CMS_ACCESS' } },
      },
    });
    userId = user.id;
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password })
      .expect(200);
    token = login.body.data.accessToken as string;
    const staff = await db.user.create({
      data: {
        email: `${randomUUID()}@example.test`,
        firstName: 'Staff without CMS',
        role: 'STAFF',
        passwordHash: await hashPassword(password),
      },
    });
    staffId = staff.id;
    const staffLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: staff.email, password })
      .expect(200);
    staffToken = staffLogin.body.data.accessToken as string;
  });

  afterEach(async () => {
    await db.cargoShippingRate.updateMany({
      data: { mode: 'MANUAL', fixedPrice: null, options: [], version: 1 },
    });
  });

  afterAll(async () => {
    if (db && userId) {
      await db.refreshSession.deleteMany({
        where: { userId: { in: [userId, staffId] } },
      });
      await db.user.deleteMany({ where: { id: { in: [userId, staffId] } } });
    }
    await app?.close();
  });

  const http = () => request(app.getHttpServer());
  const update = (service: string, body: object) =>
    http()
      .put(`/cms/cargo-rates/${service}`)
      .auth(token, { type: 'bearer' })
      .send(body);

  it('starts with manual mode independently for all services', async () => {
    const result = await http().get('/cargo-rates').expect(200);
    expect(
      result.body.data.map((rate: { service: string; mode: string }) => [
        rate.service,
        rate.mode,
      ]),
    ).toEqual([
      ['FCL', 'MANUAL'],
      ['LCL', 'MANUAL'],
      ['AIR', 'MANUAL'],
    ]);
  });

  it('saves a fixed price for one service and rejects stale writes', async () => {
    const saved = await update('AIR', {
      mode: 'FIXED',
      fixedPrice: 500_000,
      options: [],
      expectedVersion: 1,
    }).expect(200);
    expect(saved.body.data).toMatchObject({
      service: 'AIR',
      mode: 'FIXED',
      fixedPrice: 500_000,
      version: 2,
    });
    const publicRates = await http().get('/cargo-rates').expect(200);
    expect(
      publicRates.body.data.find(
        (rate: { service: string }) => rate.service === 'AIR',
      ),
    ).toMatchObject({ mode: 'FIXED', fixedPrice: 500_000 });
    expect(
      publicRates.body.data.find(
        (rate: { service: string }) => rate.service === 'LCL',
      ),
    ).toMatchObject({ mode: 'MANUAL' });
    const conflict = await update('AIR', {
      mode: 'MANUAL',
      fixedPrice: null,
      options: [],
      expectedVersion: 1,
    }).expect(409);
    expect(conflict.body.error.code).toBe('CARGO_RATE_VERSION_CONFLICT');
  });

  it('publishes distinct dropdown prices and validates their configuration', async () => {
    const options = [
      { id: randomUUID(), label: 'Baterai', price: 700_000 },
      { id: randomUUID(), label: 'Kain', price: 500_000 },
    ];
    await update('LCL', {
      mode: 'DROPDOWN',
      fixedPrice: null,
      options,
      expectedVersion: 1,
    }).expect(200);
    const result = await http().get('/cargo-rates').expect(200);
    expect(
      result.body.data.find(
        (rate: { service: string }) => rate.service === 'LCL',
      ).options,
    ).toEqual(options);
    const invalid = await update('FCL', {
      mode: 'DROPDOWN',
      fixedPrice: null,
      options: [{ ...options[0], label: ' ' }],
      expectedVersion: 1,
    }).expect(400);
    expect(invalid.body.error.fields.options).toContain('INVALID_OPTIONS');
  });

  it('requires CMS access for updates', async () => {
    await http().get('/cms/cargo-rates').expect(401);
    await http()
      .get('/cms/cargo-rates')
      .auth(staffToken, { type: 'bearer' })
      .expect(403);
    await http()
      .get('/cms/cargo-rates')
      .auth(token, { type: 'bearer' })
      .expect(200);
    await http()
      .put('/cms/cargo-rates/AIR')
      .send({
        mode: 'FIXED',
        fixedPrice: 500_000,
        options: [],
        expectedVersion: 1,
      })
      .expect(401);
    await http()
      .put('/cms/cargo-rates/AIR')
      .auth(staffToken, { type: 'bearer' })
      .send({
        mode: 'FIXED',
        fixedPrice: 500_000,
        options: [],
        expectedVersion: 1,
      })
      .expect(403);
  });
});
