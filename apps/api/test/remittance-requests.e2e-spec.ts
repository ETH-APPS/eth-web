import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';
import { RemittanceProofStorage } from '../src/remittance-payments/remittance-proof-storage.js';
import sharp from 'sharp';
import { RemittanceClock } from '../src/remittance-requests/remittance-bill.js';
import { RmbRateClock } from '../src/rmb-rate/rmb-rate-config.js';
import { RmbRateProvider } from '../src/rmb-rate/rmb-rate-provider.js';
import { SOURCE_MAX_AGE } from '../src/rmb-rate/rmb-rate-schedule.js';
import { RMB_RATE_SETTINGS_ID } from '../src/rmb-rate/rmb-rate.service.js';

const path = '/remittance/requests';
const crmPath = `/crm${path}`;
const settings = { id: RMB_RATE_SETTINGS_ID };
const sourceAt = new Date('2026-12-28T00:00:00.000Z');

describe('Remittance request API', () => {
  let app: INestApplication;
  let db: PrismaService;
  let base: string;
  let providerId: string;
  let serviceId: string;
  let serviceB: string;
  let snapshotVersion: string;
  const users: string[] = [];
  const tokens: string[] = [];
  const snapshots: string[] = [];
  const clock = { now: vi.fn(() => sourceAt) };
  const reviewAt = new Date('2026-12-28T01:02:03.456Z');
  const reviewClock = { now: vi.fn(() => reviewAt) };
  const fetchRate = vi.fn();
  const objects = new Map<string, Buffer>();
  const put = vi.fn((key: string, bytes: Buffer) => objects.set(key, bytes));
  const http = () => request(base);
  const input = (overrides = {}) => ({
    serviceId,
    inputCurrency: 'CNY',
    inputAmount: '0.05',
    snapshotVersion,
    ...overrides,
  });
  const post = (body = input(), key: string = randomUUID(), who = 0) =>
    http()
      .post(path)
      .auth(tokens[who], { type: 'bearer' })
      .set('Idempotency-Key', key)
      .send(body);
  const save = (id: string, body: object, who = 2) =>
    http()
      .patch(`${crmPath}/${id}`)
      .auth(tokens[who], { type: 'bearer' })
      .send(body);
  const decision = (
    id: string,
    action: 'approve' | 'cancel',
    body: object,
    who = 2,
  ) =>
    http()
      .post(`${crmPath}/${id}/${action}`)
      .auth(tokens[who], { type: 'bearer' })
      .send(body);
  const customerDetail = (id: string, who = 0) =>
    http().get(`${path}/${id}`).auth(tokens[who], { type: 'bearer' });
  const crmDetail = (id: string) =>
    http().get(`${crmPath}/${id}`).auth(tokens[2], { type: 'bearer' });
  const complete = async (id: string) =>
    save(id, {
      expectedVersion: 1,
      fullName: 'Synthetic recipient',
      confirmedRate: '20.00',
    }).expect(200);
  const initialSettings: {
    currentSnapshotId?: string | null;
    marginVersion?: number;
    marginRupiah?: number;
  } = {};

  async function quote(sellRate: string) {
    const snapshot = await db.rmbRateSnapshot.create({
      data: {
        bankCode: 'bca',
        currency: 'CNH',
        rateType: 'tt-counter',
        sellRate,
        sourceFetchedAt: sourceAt,
        receivedAt: sourceAt,
      },
    });
    snapshots.push(snapshot.id);
    await db.rmbRateSettings.update({
      where: settings,
      data: {
        currentSnapshotId: snapshot.id,
        marginRupiah: 0,
        marginVersion: 1,
      },
    });
    const result = await http().get('/rmb-rate').expect(200);
    expect(result.body.data).toMatchObject({
      currency: 'CNH',
      estimatedRate: sellRate,
      adminFeeRmb: '50.00',
      snapshotVersion: `${snapshot.id}:1`,
    });
    return `${snapshot.id}:1`;
  }

  beforeAll(async () => {
    if (
      !new URL(process.env.DATABASE_URL ?? 'about:blank').pathname.endsWith(
        '_test',
      )
    )
      throw new Error('Requires a dedicated *_test database');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RemittanceClock)
      .useValue(reviewClock)
      .overrideProvider(RmbRateClock)
      .useValue(clock)
      .overrideProvider(RmbRateProvider)
      .useValue({ fetchRate })
      .overrideProvider(RemittanceProofStorage)
      .useValue({
        put,
        remove: (key: string) => objects.delete(key),
        read: (key: string) => {
          const bytes = objects.get(key);
          if (!bytes) throw new Error('Missing test proof');
          return bytes;
        },
      })
      .compile();
    app = module.createNestApplication();
    await configureLogging(app);
    setupApiDocs(app);
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    db = app.get(PrismaService);
    Object.assign(
      initialSettings,
      await db.rmbRateSettings.findUniqueOrThrow({
        where: settings,
        select: {
          currentSnapshotId: true,
          marginVersion: true,
          marginRupiah: true,
        },
      }),
    );
    const password = 'synthetic-remittance-submit-123';
    const passwordHash = await hashPassword(password);
    for (const [index, role] of [
      'CUSTOMER',
      'CUSTOMER',
      'STAFF',
      'STAFF',
      'STAFF',
    ].entries()) {
      const user = await db.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          firstName: 'Fixture',
          passwordHash,
          role: role === 'STAFF' ? 'STAFF' : 'CUSTOMER',
          ...((index === 2 || index === 4) && {
            permissionGrants: { create: { permission: 'CRM_ACCESS' } },
          }),
        },
      });
      users.push(user.id);
      const login = await http()
        .post('/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      tokens.push(login.body.data.accessToken as string);
    }
    const provider = await db.remittanceProvider.create({
      data: {
        code: `request-${randomUUID()}`,
        name: 'Initial fixture provider',
        category: 'BANK',
      },
    });
    providerId = provider.id;
    [serviceId, serviceB] = await Promise.all(
      users.slice(0, 2).map(async (customerId) => {
        const service = await db.remittanceService.create({
          data: {
            customerId,
            providerId,
            accountIdentifier: 'initial-account-001',
            phone: '+86 0000',
          },
        });
        return service.id;
      }),
    );
  });

  beforeEach(async () => {
    reviewClock.now.mockReturnValue(reviewAt);
    clock.now.mockReturnValue(sourceAt);
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: {
        isActive: true,
        name: 'Initial fixture provider',
        supportedRecipientMethods: [],
        logoStorageKey: null,
      },
    });
    await db.remittanceService.update({
      where: { id: serviceId },
      data: {
        providerId,
        accountIdentifier: 'initial-account-001',
        fullName: null,
        phone: '+86 0000',
      },
    });
    snapshotVersion = await quote('10.00');
  });

  async function cleanup() {
    const request = { customerId: { in: users } };
    await db.remittancePayoutProof.deleteMany({
      where: { payoutAttempt: { bill: { request } } },
    });
    await db.remittancePayoutAttempt.deleteMany({
      where: { bill: { request } },
    });
    await db.remittancePaymentProof.deleteMany({
      where: { payment: { bill: { request } } },
    });
    await db.remittancePayment.deleteMany({ where: { bill: { request } } });
    objects.clear();
    await db.remittanceBill.deleteMany({
      where: { request: { customerId: { in: users } } },
    });
    await db.remittanceIdempotency.deleteMany({
      where: { actorId: { in: users } },
    });
    await db.remittanceActivityLog.deleteMany({
      where: { request: { customerId: { in: users } } },
    });
    await db.remittanceRequest.deleteMany({
      where: { customerId: { in: users } },
    });
    await db.remittanceService.deleteMany({
      where: {
        customerId: { in: users },
        id: { notIn: [serviceId, serviceB] },
      },
    });
    await db.remittanceRecipientQr.deleteMany({
      where: { customerId: { in: users } },
    });
  }

  afterEach(async () => {
    vi.unstubAllEnvs();
    if (db) await cleanup();
  });

  afterAll(async () => {
    try {
      if (!db) return;
      expect(fetchRate).not.toHaveBeenCalled();
      await db.rmbRateSettings.update({
        where: settings,
        data: initialSettings,
      });
      await db.rmbRateSnapshot.deleteMany({ where: { id: { in: snapshots } } });
      await db.refreshSession.deleteMany({ where: { userId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
      if (providerId)
        await db.remittanceProvider.delete({ where: { id: providerId } });
    } finally {
      await app?.close();
    }
  });

  const services = '/remittance/services';
  const qrs = '/remittance/recipient-qrs';
  const uploadQr = (file: Buffer, who = 0, url = qrs) =>
    http()
      .post(url)
      .auth(tokens[who], { type: 'bearer' })
      .attach('file', file, { filename: 'qr.png', contentType: 'image/png' });
  const readQr = (id: string, who = 0) =>
    http().get(`${qrs}/${id}/content`).auth(tokens[who], { type: 'bearer' });
  const saveService = (body: object, id?: string) =>
    (id ? http().patch(`${services}/${id}`) : http().post(services))
      .auth(tokens[0], { type: 'bearer' })
      .send(body);
  const qrImage = () =>
    sharp({ create: { width: 2, height: 2, channels: 3, background: '#000' } })
      .png()
      .toBuffer();
  const configureQrStorage = () =>
    vi.stubEnv('SPACES_REMITTANCE_PREFIX', 'remittance/recipient-test');

  it('serializes configuration changes against new recipients and submits without invalidating historical snapshots', async () => {
    configureQrStorage();
    const providerPath = '/crm/remittance/providers';
    const provider = (
      await http()
        .post(providerPath)
        .auth(tokens[2], { type: 'bearer' })
        .send({
          code: `custom-${randomUUID()}`,
          name: 'Custom',
          category: 'PLATFORM',
          supportedRecipientMethods: ['PHONE', 'BANK_ACCOUNT'],
        })
        .expect(201)
    ).body.data;
    const typed = {
      providerId: provider.id,
      recipientMethod: 'PHONE',
      phone: '+86 000',
      fullName: 'Fixture',
    };
    const saved = (await saveService(typed).expect(201)).body.data;
    const separate = (await saveService(typed).expect(201)).body.data;
    const payload = input({ serviceId: saved.id });
    const historical = (await post(payload).expect(201)).body.data;
    const toChange = (await post(payload).expect(201)).body.data;
    try {
      await db
        .$transaction(async (tx) => {
          // Hold the same write lock as CRM PATCH and launch all three consumers before committing.
          await tx.remittanceProvider.update({
            where: { id: provider.id },
            data: { supportedRecipientMethods: ['BANK_ACCOUNT'] },
          });
          const pending = [
            saveService(typed),
            saveService({ fullName: 'Not written' }, separate.id),
            post(payload),
          ].map((req) => req.then((response) => response));
          for (let attempt = 0; attempt < 200; attempt++) {
            const [{ count }] = await db.$queryRaw<{ count: number }[]>`
            SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%"RemittanceProvider" WHERE id = %FOR SHARE%'`;
            if (count === 3) return { pending };
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
          throw new Error(
            'Expected all recipient writes to wait for the provider lock',
          );
        })
        .then(async ({ pending }) => {
          for (const response of await Promise.all(pending)) {
            expect(response.status).toBe(400);
            expect(response.body.error.fields.recipientMethod).toEqual([
              'UNSUPPORTED_METHOD',
            ]);
          }
        });
      const { body: services } = await http()
        .get('/remittance/services')
        .auth(tokens[0], { type: 'bearer' })
        .expect(200);
      expect(services.data.items).toContainEqual(
        expect.objectContaining({
          id: saved.id,
          fullName: 'Fixture',
          recipientMethod: 'PHONE',
          provider: expect.objectContaining({
            supportedRecipientMethods: ['BANK_ACCOUNT'],
            logoUrl: null,
          }),
        }),
      );
      expect(
        (await customerDetail(historical.id).expect(200)).body.data
          .recipientData,
      ).toEqual({
        ...historical.recipientData,
        provider: { ...historical.recipientData.provider, logoUrl: null },
      });
      const approved = (
        await save(historical.id, {
          expectedVersion: 1,
          confirmedRate: '20.00',
        }).expect(200)
      ).body.data;
      await decision(historical.id, 'approve', {
        expectedVersion: approved.version,
      }).expect(200);
      expect(
        (await customerDetail(historical.id).expect(200)).body.data.bill
          .recipientSnapshot,
      ).toMatchObject({ recipientMethod: 'PHONE', phone: '+86 000' });
      const changed = {
        expectedVersion: 1,
        recipientMethod: 'BANK_ACCOUNT',
        bankName: 'Fixture Bank',
        accountNumber: '00123',
      };
      await save(toChange.id, { ...changed, accountNumber: undefined }).expect(
        400,
      );
      await save(toChange.id, changed)
        .expect(200)
        .expect(({ body }) =>
          expect(body.data.recipientData).toMatchObject({
            recipientMethod: 'BANK_ACCOUNT',
            accountNumber: '00123',
            phone: null,
          }),
        );
      await post(payload).expect(201);
    } finally {
      await cleanup();
      await db.remittanceProvider.delete({ where: { id: provider.id } });
    }
  });

  it('validates the scoped method matrix and merges PATCH without inheriting another destination', async () => {
    configureQrStorage();
    const { body } = await http()
      .get('/remittance/providers')
      .auth(tokens[0], { type: 'bearer' })
      .expect(200);
    const ids = new Map<string, string>(
      body.data.map((p: { code: string; id: string }) => [p.code, p.id]),
    );
    expect(body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'alipay',
          supportedRecipientMethods: ['QR', 'PHONE'],
        }),
        expect.objectContaining({
          code: 'wechat-pay',
          supportedRecipientMethods: ['QR'],
        }),
        expect.objectContaining({
          code: 'bank-of-china',
          supportedRecipientMethods: ['BANK_ACCOUNT'],
        }),
      ]),
    );
    const qrAssetId = (await uploadQr(await qrImage()).expect(201)).body.data
      .qrAssetId as string;
    const fields = {
      QR: { qrAssetId },
      PHONE: { phone: '+86 000' },
      BANK_ACCOUNT: { bankName: 'Fixture Bank', accountNumber: '00042' },
    };
    for (const [code, methods] of Object.entries({
      alipay: ['QR', 'PHONE'],
      'wechat-pay': ['QR'],
      'bank-of-china': ['BANK_ACCOUNT'],
    })) {
      for (const [recipientMethod, destination] of Object.entries(fields)) {
        const valid = methods.includes(recipientMethod);
        const payload = {
          providerId: ids.get(code),
          recipientMethod,
          fullName: 'Fixture',
          ...destination,
        };
        const response = await saveService(payload).expect(valid ? 201 : 400);
        if (valid) {
          expect(response.body.data).toMatchObject({
            recipientMethod,
            ...destination,
            accountIdentifier: null,
          });
          const submitted = (
            await post(input({ serviceId: response.body.data.id })).expect(201)
          ).body.data;
          const reviewed = (
            await save(submitted.id, {
              expectedVersion: 1,
              confirmedRate: '20.00',
            }).expect(200)
          ).body.data;
          const approved = (
            await decision(submitted.id, 'approve', {
              expectedVersion: reviewed.version,
            }).expect(200)
          ).body.data;
          expect(approved.bill.recipientSnapshot).toMatchObject({
            schemaVersion: 2,
            provider: { code },
            recipientMethod,
            fullName: 'Fixture',
            phone: null,
            bankName: null,
            accountNumber: null,
            qrAssetId: null,
            ...destination,
          });
          await saveService({ ...payload, fullName: undefined }).expect(400);
          await saveService({
            providerId: ids.get(code),
            recipientMethod,
            fullName: 'Fixture',
          }).expect(400);
        } else
          expect(response.body.error.fields.recipientMethod).toEqual([
            'UNSUPPORTED_METHOD',
          ]);
      }
    }
    await saveService({
      providerId: ids.get('bank-of-china'),
      recipientMethod: 'BANK_ACCOUNT',
      fullName: 'Fixture',
      ...fields.BANK_ACCOUNT,
      accountNumber: 42,
    }).expect(400);
    const saved = (
      await saveService({
        providerId: ids.get('alipay'),
        recipientMethod: 'QR',
        fullName: 'Fixture',
        qrAssetId,
      }).expect(201)
    ).body.data;
    await saveService({ fullName: 'Updated' }, saved.id)
      .expect(200)
      .expect(({ body }) => expect(body.data.qrAssetId).toBe(qrAssetId));
    await saveService({ phone: '+86 000' }, saved.id).expect(400);
    await saveService({ recipientMethod: 'PHONE' }, saved.id).expect(400);
    await saveService({ recipientMethod: 'PHONE', ...fields.PHONE }, saved.id)
      .expect(200)
      .expect(({ body }) => expect(body.data.qrAssetId).toBeNull());
    await saveService(
      { providerId: ids.get('wechat-pay'), recipientMethod: 'QR' },
      saved.id,
    ).expect(400);
    await saveService(
      { providerId: ids.get('wechat-pay'), recipientMethod: 'QR', qrAssetId },
      saved.id,
    )
      .expect(200)
      .expect(({ body }) => expect(body.data.phone).toBeNull());
    for (const code of ['alibaba', '1688', 'taobao']) {
      const response = await saveService({
        providerId: ids.get(code),
        accountIdentifier: '00042',
        phone: '+86 000',
      }).expect(201);
      await post(input({ serviceId: response.body.data.id }))
        .expect(201)
        .expect(({ body }) =>
          expect(body.data.recipientData).not.toHaveProperty('schemaVersion'),
        );
    }
  });

  it.each([undefined, 'false'] as const)(
    'keeps QR ownership and the final Bill destination with obsolete recipient flag %s',
    async (flagValue) => {
      vi.stubEnv('REMITTANCE_RECIPIENT_V2_ENABLED', flagValue);
      configureQrStorage();
      const { id: alipay } = await db.remittanceProvider.findUniqueOrThrow({
        where: { code: 'alipay' },
      });
      const image = await qrImage();
      const crmUploadPath = `/crm/remittance/customers/${users[0]}/recipient-qrs`;
      await uploadQr(image, 0, crmUploadPath).expect(403);
      await uploadQr(
        image,
        2,
        `/crm/remittance/customers/${users[3]}/recipient-qrs`,
      ).expect(404);
      const a = (await uploadQr(image, 2, crmUploadPath).expect(201)).body.data;
      expect(a).not.toHaveProperty('storageKey');
      expect(
        await db.remittanceRecipientQr.findUniqueOrThrow({
          where: { id: a.qrAssetId },
        }),
      ).toMatchObject({
        customerId: users[0],
        uploadedById: users[2],
        storageKey: `remittance/recipient-test/recipient-qrs/${a.qrAssetId}`,
      });
      const foreign = (await uploadQr(image, 1).expect(201)).body.data;
      await readQr(a.qrAssetId, 1).expect(404);
      await readQr(a.qrAssetId)
        .expect(200)
        .expect('Cache-Control', 'no-store')
        .expect(
          'Content-Disposition',
          'attachment; filename="recipient-qr.png"',
        );
      await saveService({
        providerId: alipay,
        recipientMethod: 'QR',
        fullName: 'Fixture',
        qrAssetId: foreign.qrAssetId,
      }).expect(400);
      const saved = (
        await saveService({
          providerId: alipay,
          recipientMethod: 'PHONE',
          fullName: 'Fixture',
          phone: '+86 000',
        }).expect(201)
      ).body.data;
      const key = randomUUID();
      const payload = input({ serviceId: saved.id });
      const submitted = (await post(payload, key).expect(201)).body.data;
      const other = (await post(payload).expect(201)).body.data;
      await save(submitted.id, {
        expectedVersion: 1,
        recipientMethod: 'QR',
        qrAssetId: foreign.qrAssetId,
      }).expect(400);
      const corrected = (
        await save(submitted.id, {
          expectedVersion: 1,
          recipientMethod: 'QR',
          qrAssetId: a.qrAssetId,
          confirmedRate: '20.00',
        }).expect(200)
      ).body.data;
      expect(corrected.recipientData).toMatchObject({
        schemaVersion: 2,
        recipientMethod: 'QR',
        phone: null,
        qrAssetId: a.qrAssetId,
        bankName: null,
        accountNumber: null,
      });
      expect(corrected.recipientData).not.toHaveProperty('accountIdentifier');
      expect(
        (
          await db.remittanceService.findUniqueOrThrow({
            where: { id: saved.id },
          })
        ).qrAssetId,
      ).toBe(a.qrAssetId);
      expect(
        (await customerDetail(other.id).expect(200)).body.data.recipientData
          .recipientMethod,
      ).toBe('PHONE');
      const approved = (
        await decision(submitted.id, 'approve', {
          expectedVersion: corrected.version,
        }).expect(200)
      ).body.data;
      const b = (await uploadQr(image).expect(201)).body.data;
      expect(b.qrAssetId).not.toBe(a.qrAssetId);
      await saveService({ qrAssetId: b.qrAssetId }, saved.id).expect(200);
      await db.remittanceBill.update({
        where: { id: approved.bill.id },
        data: { status: 'PAID' },
      });
      const detail = (await customerDetail(submitted.id).expect(200)).body.data;
      expect(detail.bill.recipientSnapshot.qrAssetId).toBe(a.qrAssetId);
      expect(detail.recreateRemit).toMatchObject({
        serviceId: null,
        recipientSnapshot: { qrAssetId: a.qrAssetId },
      });
      await http()
        .get(`${path}/${submitted.id}/documents`)
        .auth(tokens[0], { type: 'bearer' })
        .expect(200)
        .expect(({ body }) => expect(body.data).toEqual([]));
      await readQr(a.qrAssetId, 1).expect(404);
      await readQr(a.qrAssetId, 2).expect(200);
      await readQr(a.qrAssetId).expect(200);
      expect((await post(payload, key).expect(201)).body.data).toEqual(
        submitted,
      );
    },
  );

  it('keeps old snapshots usable but requires scoped legacy services to be updated before submitting again', async () => {
    // Simulate a legacy provider gaining typed methods after a request was saved.
    const legacy = (
      await saveService({
        providerId,
        accountIdentifier: 'legacy',
        phone: '+86 000',
      }).expect(201)
    ).body.data;
    const payload = input({ serviceId: legacy.id });
    const key = randomUUID();
    const old = (await post(payload, key).expect(201)).body.data;
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: { supportedRecipientMethods: ['PHONE'] },
    });
    expect((await post(payload, key).expect(201)).body.data).toEqual(old);
    await post(payload)
      .expect(409)
      .expect(({ body }) =>
        expect(body.error.code).toBe('REMITTANCE_RECIPIENT_UPDATE_REQUIRED'),
      );
    await customerDetail(old.id)
      .expect(200)
      .expect(({ body }) =>
        expect(body.data.recipientData.accountIdentifier).toBe('legacy'),
      );
    const review = await complete(old.id);
    await decision(old.id, 'approve', {
      expectedVersion: review.body.data.version,
    }).expect(200);
    await saveService(
      { recipientMethod: 'PHONE', fullName: 'Fixture', phone: '+86 000' },
      legacy.id,
    ).expect(200);
    await post(payload)
      .expect(201)
      .expect(({ body }) =>
        expect(body.data.recipientData).toMatchObject({
          schemaVersion: 2,
          qrAssetId: null,
        }),
      );
  });

  it('rejects invalid QR files and cleans up only when commit cannot have occurred', async () => {
    const image = await qrImage();
    vi.stubEnv('SPACES_REMITTANCE_PREFIX', undefined);
    await uploadQr(image).expect(503);
    configureQrStorage();
    await uploadQr(Buffer.from('not PNG')).expect(400);
    await uploadQr(Buffer.alloc(5 * 1024 * 1024 + 1)).expect(413);
    put.mockImplementationOnce((key, bytes) => {
      objects.set(key, bytes);
      throw new Error('synthetic storage failure');
    });
    await uploadQr(image).expect(503);
    expect(objects.size).toBe(0);
    await db.$executeRawUnsafe(
      `ALTER TABLE "RemittanceRecipientQr" ADD CONSTRAINT "reject_fixture_qr" CHECK (false) NOT VALID`,
    );
    try {
      await uploadQr(image).expect(500);
      expect(objects.size).toBe(0);
    } finally {
      await db.$executeRawUnsafe(
        `ALTER TABLE "RemittanceRecipientQr" DROP CONSTRAINT "reject_fixture_qr"`,
      );
    }
    const transact = db.$transaction.bind(db);
    const commit = vi
      .spyOn(db, '$transaction')
      .mockImplementationOnce(async (callback) => {
        if (typeof callback !== 'function')
          throw new Error('Expected interactive transaction');
        await transact(callback);
        throw new Error('synthetic lost COMMIT response');
      });
    try {
      await uploadQr(image).expect(500);
    } finally {
      commit.mockRestore();
    }
    const asset = await db.remittanceRecipientQr.findFirstOrThrow({
      where: { customerId: users[0] },
    });
    expect(objects.has(asset.storageKey)).toBe(true);
    await readQr(asset.id).expect(200);
  });

  it('rounds CNY total half-up, adds 50 CNY outside the principal, and stores the original audit atomically', async () => {
    const body = input();
    const savedBefore = await db.remittanceService.findUniqueOrThrow({
      where: { id: serviceId },
    });
    const result = await post(body)
      .expect(201)
      .expect('cache-control', 'no-store');
    const data = result.body.data;
    expect(result.body.request_id).toEqual(expect.any(String));
    expect(data).toMatchObject({
      reference: /^RMT-[0-9A-F]{32}$/,
      status: 'PENDING_REVIEW',
      customerStatus: 'PENDING_REVIEW',
      providerId,
      serviceId,
      version: 1,
      receiveAmountCny: '0.05',
      adminFeeCny: '50.00',
      estimatedRate: '10.00',
      estimatedTotalPayableIdr: '501',
      estimatedRateSourceAt: sourceAt.toISOString(),
      estimatedRateVersion: snapshotVersion,
      recipientData: {
        provider: { id: providerId, name: 'Initial fixture provider' },
        accountIdentifier: 'initial-account-001',
        fullName: null,
        phone: '+86 0000',
      },
    });
    expect(data).not.toHaveProperty('customerId');
    expect(data).not.toHaveProperty('bill');
    expect(
      await db.remittanceService.findUniqueOrThrow({
        where: { id: serviceId },
      }),
    ).toEqual(savedBefore);
    const audit = await db.remittanceActivityLog.findMany({
      where: { requestId: data.id },
    });
    expect(audit).toEqual([
      expect.objectContaining({
        actorId: users[0],
        action: 'REQUEST_CREATED',
        metadata: expect.objectContaining({
          input: body,
          recipientData: data.recipientData,
          estimate: expect.objectContaining({
            estimatedTotalPayableIdr: '501',
            currency: 'CNH',
          }),
        }),
      }),
    ]);
    expect(
      await db.remittanceIdempotency.findFirstOrThrow({
        where: { resourceId: data.id },
      }),
    ).toMatchObject({ response: data });
    const tables = await db.$queryRaw<
      { tablename: string }[]
    >`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND (tablename LIKE 'Remittance%' OR tablename = 'PaymentBankAccount') ORDER BY tablename`;
    expect(tables.map(({ tablename }) => tablename)).toEqual([
      'PaymentBankAccount',
      'RemittanceActivityLog',
      'RemittanceBill',
      'RemittanceIdempotency',
      'RemittancePayment',
      'RemittancePaymentProof',
      'RemittancePayoutAttempt',
      'RemittancePayoutProof',
      'RemittanceProvider',
      'RemittanceRecipientQr',
      'RemittanceRefund',
      'RemittanceRefundProof',
      'RemittanceRequest',
      'RemittanceService',
    ]);
    expect(
      await db.remittanceBill.count({ where: { requestId: data.id } }),
    ).toBe(0);
    expect(
      await db.remittancePayment.count({
        where: { bill: { requestId: data.id } },
      }),
    ).toBe(0);
  });

  it('converts IDR before admin, rounding an exact half cent up, and rejects zero recipient amount', async () => {
    snapshotVersion = await quote('200.00');
    const result = await post(
      input({ inputCurrency: 'IDR', inputAmount: '1' }),
    ).expect(201);
    expect(result.body.data).toMatchObject({
      receiveAmountCny: '0.01',
      estimatedTotalPayableIdr: '10002',
    });
    snapshotVersion = await quote('201.00');
    const tiny = await post(
      input({ inputCurrency: 'IDR', inputAmount: '1' }),
    ).expect(400);
    expect(tiny.body.error.fields.inputAmount).toEqual([
      'BELOW_MINIMUM_RECEIVE',
    ]);
  });

  it('checks amount precision, native decimal capacity and result overflow before writing', async () => {
    snapshotVersion = await quote('999999999999.99');
    for (const [patch, error] of [
      [{ inputAmount: '1000000000000000000' }, 'MAX_VALUE'],
      [{ inputAmount: '999999999999999999.99' }, 'AMOUNT_OVERFLOW'],
      [{ inputCurrency: 'IDR', inputAmount: '1.00' }, 'INVALID_PRECISION'],
      [{ inputAmount: '0.00' }, 'MIN_VALUE'],
      [{ inputAmount: '1.001' }, 'INVALID_FORMAT'],
      [{ inputAmount: '1e2' }, 'INVALID_FORMAT'],
      [{ inputAmount: 10 }, 'INVALID_TYPE'],
    ] as const) {
      const result = await post(input(patch)).expect(400);
      expect(result.body.error.fields.inputAmount).toContain(error);
    }
    expect(
      await db.remittanceRequest.count({ where: { customerId: users[0] } }),
    ).toBe(0);
    expect(
      await db.remittanceIdempotency.count({ where: { actorId: users[0] } }),
    ).toBe(0);
  });

  it('uses the stored quote and rejects changed margin or snapshot, unavailable and expired with the existing error codes', async () => {
    const key = randomUUID();
    const original = input();
    await db.rmbRateSettings.update({
      where: settings,
      data: { marginVersion: 2, marginRupiah: 1 },
    });
    expect((await post(original, key).expect(409)).body.error.code).toBe(
      'REMITTANCE_ESTIMATE_CHANGED',
    );
    const quoteAfterMargin = (await http().get('/rmb-rate').expect(200)).body
      .data.snapshotVersion as string;
    snapshotVersion = await quote('15.00');
    expect(
      (
        await post(input({ snapshotVersion: quoteAfterMargin }), key).expect(
          409,
        )
      ).body.error.code,
    ).toBe('REMITTANCE_ESTIMATE_CHANGED');
    clock.now.mockReturnValue(new Date(sourceAt.getTime() + SOURCE_MAX_AGE));
    expect((await post(input(), key).expect(503)).body.error).toEqual(
      (await http().get('/rmb-rate').expect(503)).body.error,
    );
    expect((await post(input(), key).expect(503)).body.error.code).toBe(
      'RMB_RATE_EXPIRED',
    );
    await db.rmbRateSettings.update({
      where: settings,
      data: { currentSnapshotId: null },
    });
    expect((await post(input(), key).expect(503)).body.error.code).toBe(
      'RMB_RATE_UNAVAILABLE',
    );
    expect(
      await db.remittanceRequest.count({ where: { customerId: users[0] } }),
    ).toBe(0);
    clock.now.mockReturnValue(sourceAt);
    snapshotVersion = await quote('15.00');
    await post(input(), key).expect(201);
  });

  it('rejects foreign/missing services, inactive providers, forged fields, and invalid or duplicate headers', async () => {
    for (const id of [serviceB, randomUUID()]) {
      const result = await post(input({ serviceId: id })).expect(400);
      expect(result.body.error.fields).toEqual({
        serviceId: ['INVALID_REFERENCE'],
      });
    }
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: { isActive: false },
    });
    expect((await post().expect(400)).body.error.fields).toEqual({
      serviceId: ['PROVIDER_INACTIVE'],
    });
    const forged = {
      customerId: users[1],
      status: 'PENDING_REVIEW',
      providerId,
      confirmedRate: '1.00',
      estimatedTotalPayableIdr: '1',
    };
    const rejected = await post(input(forged)).expect(400);
    for (const field of Object.keys(forged))
      expect(rejected.body.error.fields[field]).toEqual(['UNKNOWN_FIELD']);
    const withoutKey = () =>
      http().post(path).auth(tokens[0], { type: 'bearer' }).send(input());
    expect(
      (await withoutKey().expect(400)).body.error.fields['Idempotency-Key'],
    ).toEqual(['REQUIRED']);
    for (const value of ['x'.repeat(129), 'a b', 'one, two']) {
      expect(
        (await withoutKey().set('Idempotency-Key', value).expect(400)).body
          .error.fields['Idempotency-Key'],
      ).toEqual(['INVALID_FORMAT']);
    }
    expect(
      await db.remittanceRequest.count({ where: { customerId: users[0] } }),
    ).toBe(0);
  });

  it('serializes concurrent retries and replays the original output after service, provider and quote change', async () => {
    const key = randomUUID();
    const body = input();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => post(body, key).expect(201)),
    );
    const data = results[0].body.data;
    expect(results.map((result) => result.body.data)).toEqual(
      Array.from({ length: 6 }, () => data),
    );
    expect(
      await db.remittanceRequest.count({ where: { customerId: users[0] } }),
    ).toBe(1);
    expect(
      await db.remittanceActivityLog.count({ where: { requestId: data.id } }),
    ).toBe(1);
    expect(
      await db.remittanceIdempotency.count({
        where: { actorId: users[0], key },
      }),
    ).toBe(1);
    await post(input({ serviceId: serviceB }), key, 1).expect(201);
    await http()
      .patch(`/remittance/services/${serviceId}`)
      .auth(tokens[0], { type: 'bearer' })
      .send({ accountIdentifier: 'updated-account' })
      .expect(200);
    await http()
      .patch(`/crm/remittance/providers/${providerId}`)
      .auth(tokens[2], { type: 'bearer' })
      .send({ isActive: false, name: 'Renamed provider' })
      .expect(200);
    await db.rmbRateSettings.update({
      where: settings,
      data: { currentSnapshotId: null },
    });
    expect((await post(body, key).expect(201)).body.data).toEqual(data);
    expect(
      (await post({ ...body, inputAmount: '0.06' }, key).expect(409)).body.error
        .code,
    ).toBe('REMITTANCE_IDEMPOTENCY_CONFLICT');
    expect((await customerDetail(data.id).expect(200)).body.data).toMatchObject(
      data,
    );
  });

  it('rolls back request and activity if writing the idempotency result fails, then allows the same key', async () => {
    const key = 'rollback-fixture';
    // A fixture-only constraint rejects the last write after Request and activity have been inserted.
    await db.$executeRaw`ALTER TABLE "RemittanceIdempotency" ADD CONSTRAINT "remittance_test_reject_key" CHECK (key <> 'rollback-fixture')`;
    try {
      await post(input(), key).expect(500);
      expect(
        await db.remittanceRequest.count({ where: { customerId: users[0] } }),
      ).toBe(0);
      expect(
        await db.remittanceActivityLog.count({ where: { actorId: users[0] } }),
      ).toBe(0);
      expect(
        await db.remittanceIdempotency.count({ where: { actorId: users[0] } }),
      ).toBe(0);
    } finally {
      await db.$executeRaw`ALTER TABLE "RemittanceIdempotency" DROP CONSTRAINT "remittance_test_reject_key"`;
    }
    await post(input(), key).expect(201);
  });

  it('scopes customer reads, gates CRM, and paginates deterministic filtered summaries without exposing recipient data', async () => {
    const a = (await post().expect(201)).body.data;
    const b = (
      await post(input({ serviceId: serviceB }), randomUUID(), 1).expect(201)
    ).body.data;
    const c = (await post().expect(201)).body.data;
    const createdAt = new Date('2026-12-28T00:00:00Z');
    await db.remittanceRequest.updateMany({
      where: { id: { in: [a.id, b.id, c.id] } },
      data: { createdAt },
    });
    const mine = () => http().get(path).auth(tokens[0], { type: 'bearer' });
    const ids = [String(a.id), String(c.id)].sort((x, y) => y.localeCompare(x));
    for (const page of [1, 2, 3]) {
      const result = await mine()
        .query({
          page,
          limit: 1,
          status: 'PENDING_REVIEW',
          customerStatus: 'PENDING_REVIEW',
          createdFrom: createdAt.toISOString(),
          createdBefore: '2026-12-28T00:00:00.001Z',
        })
        .expect(200)
        .expect('cache-control', 'no-store');
      expect(result.body.data.pagination).toEqual({
        page,
        limit: 1,
        total: 2,
        totalPages: 2,
      });
      expect(result.body.data.items.map((x: { id: string }) => x.id)).toEqual(
        ids.slice(page - 1, page),
      );
      expect(result.body.data.items[0]?.recipientData).toBeUndefined();
    }
    expect(
      (await mine().query({ reference: b.reference }).expect(200)).body.data
        .items,
    ).toEqual([]);
    await mine().query({ customerId: users[1] }).expect(400);
    await mine()
      .query({
        createdFrom: createdAt.toISOString(),
        createdBefore: createdAt.toISOString(),
      })
      .expect(400);
    const foreign = await http()
      .get(`${path}/${b.id}`)
      .auth(tokens[0], { type: 'bearer' })
      .expect(404)
      .expect('cache-control', 'no-store');
    const missing = await http()
      .get(`${path}/${randomUUID()}`)
      .auth(tokens[0], { type: 'bearer' })
      .expect(404);
    expect(foreign.body.error).toEqual(missing.body.error);
    const own = await http()
      .get(`${path}/${a.id}`)
      .auth(tokens[0], { type: 'bearer' })
      .expect(200);
    expect(own.body.data).not.toHaveProperty('activities');
    const crm = await http()
      .get(crmPath)
      .auth(tokens[2], { type: 'bearer' })
      .query({ customerId: users[1], providerId, reference: b.reference })
      .expect(200);
    expect(crm.body.data).toMatchObject({
      items: [{ id: b.id, customerId: users[1] }],
      pagination: { total: 1 },
    });
    const detail = await http()
      .get(`${crmPath}/${b.id}`)
      .auth(tokens[2], { type: 'bearer' })
      .expect(200);
    expect(detail.body.data).toMatchObject({
      customerId: users[1],
      activities: [{ actorId: users[1], action: 'REQUEST_CREATED' }],
    });
    for (const url of [path, `${path}/${a.id}`, crmPath, `${crmPath}/${a.id}`])
      await http().get(url).expect(401);
    await http().post(path).send(input()).expect(401);
    await post(input(), randomUUID(), 2).expect(403);
    await http().get(path).auth(tokens[2], { type: 'bearer' }).expect(403);
    for (const who of [0, 3])
      for (const url of [crmPath, `${crmPath}/${a.id}`])
        await http().get(url).auth(tokens[who], { type: 'bearer' }).expect(403);
  });

  it('saves only working corrections, syncs the owned origin and preserves the estimate and other snapshots', async () => {
    const original = (await post().expect(201)).body.data;
    const other = (await post().expect(201)).body.data;
    const newProvider = await db.remittanceProvider.findFirstOrThrow({
      where: { id: { not: providerId }, isActive: true },
    });
    const updated = (
      await save(original.id, {
        expectedVersion: 1,
        providerId: newProvider.id,
        accountIdentifier: ' 00012 ',
        fullName: 'Recipient updated',
        phone: '+86 0001',
        receiveAmountCny: '2.50',
        confirmedRate: '20.00',
      })
        .expect(200)
        .expect('cache-control', 'no-store')
    ).body.data;
    expect(updated).toMatchObject({
      status: 'PENDING_REVIEW',
      version: 2,
      bill: null,
      receiveAmountCny: '2.50',
      estimatedRate: '10.00',
      estimatedTotalPayableIdr: '501',
      estimatedRateVersion: original.estimatedRateVersion,
      previewTotalPayableIdr: '1050',
      providerId: newProvider.id,
    });
    expect(updated.activities).toMatchObject([
      {
        action: 'REQUEST_CREATED',
        metadata: {
          input: { inputAmount: '0.05' },
          recipientData: original.recipientData,
        },
      },
      {
        action: 'REQUEST_UPDATED',
        actorId: users[2],
        metadata: {
          previousVersion: 1,
          version: 2,
          originUpdated: true,
          before: {
            recipientData: original.recipientData,
            receiveAmountCny: '0.05',
            confirmedRate: null,
          },
          after: {
            recipientData: updated.recipientData,
            receiveAmountCny: '2.50',
            confirmedRate: '20.00',
          },
        },
      },
    ]);
    const origin = await db.remittanceService.findUniqueOrThrow({
      where: { id: serviceId },
    });
    expect(origin).toMatchObject({
      providerId: newProvider.id,
      accountIdentifier: '00012',
      fullName: 'Recipient updated',
      phone: '+86 0001',
    });
    expect(
      (await customerDetail(other.id).expect(200)).body.data,
    ).toMatchObject(other);
    expect(
      await db.remittanceBill.count({ where: { requestId: original.id } }),
    ).toBe(0);
    const stale = await save(original.id, {
      expectedVersion: 1,
      accountIdentifier: 'must-not-write',
    }).expect(409);
    expect(stale.body.error.code).toBe('REMITTANCE_REQUEST_VERSION_CONFLICT');
    expect((await crmDetail(original.id).expect(200)).body.data).toEqual({
      ...updated,
      recipientData: {
        ...updated.recipientData,
        provider: { ...updated.recipientData.provider, logoUrl: null },
      },
    });
    expect(
      await db.remittanceService.findUnique({ where: { id: serviceId } }),
    ).toEqual(origin);
    const changedRate = await save(original.id, {
      expectedVersion: 2,
      confirmedRate: '30',
    }).expect(200);
    expect(changedRate.body.data).toMatchObject({
      receiveAmountCny: '2.50',
      previewTotalPayableIdr: '1575',
      estimatedTotalPayableIdr: '501',
    });
  });

  it('keeps Request corrections local when the original service is missing or not owned', async () => {
    const detached = (await post().expect(201)).body.data;
    const mismatched = (await post().expect(201)).body.data;
    await db.remittanceRequest.update({
      where: { id: detached.id },
      data: { serviceId: null },
    });
    await db.remittanceRequest.update({
      where: { id: mismatched.id },
      data: { serviceId: serviceB },
    });
    const where = { id: { in: [serviceId, serviceB] } };
    const before = await db.remittanceService.findMany({
      where,
      orderBy: { id: 'asc' },
    });
    for (const { id } of [detached, mismatched]) {
      const result = await save(id, {
        expectedVersion: 1,
        phone: 'reviewed-phone',
      }).expect(200);
      expect(result.body.data).toMatchObject({
        version: 2,
        recipientData: { phone: 'reviewed-phone' },
        activities: [
          { action: 'REQUEST_CREATED' },
          { metadata: { originUpdated: false } },
        ],
      });
    }
    expect(
      await db.remittanceService.findMany({ where, orderBy: { id: 'asc' } }),
    ).toEqual(before);
  });

  it('rejects incomplete approval, invalid rates/amounts, overflow and missing versions without writes', async () => {
    const { id } = (await post().expect(201)).body.data;
    const incomplete = await decision(id, 'approve', {
      expectedVersion: 1,
    }).expect(400);
    expect(incomplete.body.error.fields).toEqual({
      fullName: ['REQUIRED'],
    });
    for (const input of [
      { confirmedRate: '0' },
      { confirmedRate: '1.234' },
      { confirmedRate: '-1' },
      { confirmedRate: 1 },
      { confirmedRate: null },
      { receiveAmountCny: '0' },
      { accountIdentifier: null },
      {
        receiveAmountCny: '999999999999999999.99',
        confirmedRate: '999999999999.99',
      },
      { providerId: randomUUID() },
    ])
      await save(id, { expectedVersion: 1, ...input }).expect(400);
    await save(id, { fullName: 'Missing version' }).expect(400);
    await decision(id, 'approve', {}).expect(400);
    await decision(id, 'approve', { expectedVersion: '1' }).expect(400);
    const read = await crmDetail(id).expect(200);
    expect(read.body.data).toMatchObject({
      version: 1,
      confirmedRate: null,
      bill: null,
      activities: [{ action: 'REQUEST_CREATED' }],
    });
  });

  it.each(['changed', 'expired', 'missing'])(
    'approves without PATCH using the stored estimate when the global quote is %s',
    async (quoteState) => {
      await db.remittanceService.update({
        where: { id: serviceId },
        data: { fullName: 'Synthetic recipient' },
      });
      const { id } = (await post().expect(201)).body.data;
      const before = await db.remittanceRequest.findUniqueOrThrow({
        where: { id },
      });
      expect(before.confirmedRate).toBeNull();

      if (quoteState === 'changed') {
        await quote('30.00');
      } else if (quoteState === 'expired') {
        const expiredAt = new Date(sourceAt.getTime() + SOURCE_MAX_AGE);
        clock.now.mockReturnValue(expiredAt);
        reviewClock.now.mockReturnValue(expiredAt);
        await http()
          .get('/rmb-rate')
          .expect(503)
          .expect(({ body }) => {
            expect(body.error.code).toBe('RMB_RATE_EXPIRED');
          });
      } else {
        await db.rmbRateSettings.update({
          where: settings,
          data: { currentSnapshotId: null },
        });
        await http()
          .get('/rmb-rate')
          .expect(503)
          .expect(({ body }) => {
            expect(body.error.code).toBe('RMB_RATE_UNAVAILABLE');
          });
      }

      const { body } = await decision(id, 'approve', {
        expectedVersion: 1,
      }).expect(200);
      expect(body.data).toMatchObject({
        status: 'APPROVED',
        version: 2,
        confirmedRate: '10.00',
        bill: { confirmedRate: '10.00', totalPayableIdr: '501' },
        activities: [
          { action: 'REQUEST_CREATED' },
          {
            action: 'REQUEST_APPROVED',
            metadata: {
              confirmedRate: '10.00',
              rateSource: 'estimatedRate',
              previousVersion: 1,
              version: 2,
            },
          },
        ],
      });
      expect(
        await db.remittanceRequest.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({
        confirmedRate: before.estimatedRate,
        estimatedRate: before.estimatedRate,
        estimatedRateSourceAt: before.estimatedRateSourceAt,
        estimatedRateVersion: before.estimatedRateVersion,
        estimatedTotalPayableIdr: before.estimatedTotalPayableIdr,
      });
      const bill = await db.remittanceBill.findFirstOrThrow({
        where: { requestId: id },
      });
      expect(bill.confirmedRate).toEqual(before.estimatedRate);
      expect(bill.totalPayableIdr.toFixed(0)).toBe('501');
    },
  );

  it('reads legacy detail without inventing a provider identity and falls back to the Bill snapshot when present', async () => {
    const { id, recipientData } = (await post().expect(201)).body.data;
    await complete(id);
    const approved = (
      await decision(id, 'approve', { expectedVersion: 2 }).expect(200)
    ).body.data;
    const legacy = { fullName: 'Legacy recipient', phone: null };
    await db.remittanceRequest.update({
      where: { id },
      data: { recipientData: legacy },
    });
    vi.stubEnv('SPACES_CDN_BASE_URL', 'https://cdn.example.test');
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: { logoStorageKey: 'remittance-providers/legacy.webp' },
    });
    const detail = (await customerDetail(id).expect(200)).body.data;
    expect(detail.recipientData).toEqual({
      ...legacy,
      provider: {
        ...recipientData.provider,
        logoUrl: 'https://cdn.example.test/remittance-providers/legacy.webp',
      },
    });
    expect(detail.bill.recipientSnapshot).toEqual(
      approved.bill.recipientSnapshot,
    );

    await db.remittanceBill.update({
      where: { id: approved.bill.id },
      data: { recipientSnapshot: legacy },
    });
    expect(
      (await customerDetail(id).expect(200)).body.data.recipientData,
    ).toEqual({
      ...legacy,
      provider: null,
    });
  });

  it('retains the snapshot identity when the optional master lookup finds no row', async () => {
    const { id, recipientData } = (await post().expect(201)).body.data;
    // The FK prevents creating an orphan via ordinary fixture writes.
    const lookup = vi
      .spyOn(db.remittanceProvider, 'findUnique')
      .mockResolvedValueOnce(null);
    try {
      expect(
        (await customerDetail(id).expect(200)).body.data.recipientData.provider,
      ).toEqual({
        ...recipientData.provider,
        logoUrl: null,
      });
      expect(lookup).toHaveBeenCalledWith({
        where: { id: providerId },
        select: { logoStorageKey: true },
      });
    } finally {
      lookup.mockRestore();
    }
  });

  it('approves a frozen Bill after provider deactivation, with effective expiry on the exact boundary', async () => {
    vi.stubEnv('SPACES_CDN_BASE_URL', 'https://cdn.example.test/');
    const logoKey = 'remittance-providers/initial logo.webp';
    const latestLogoKey = 'remittance-providers/latest logo.webp';
    const originalInput = input();
    const key = randomUUID();
    const original = (await post(originalInput, key).expect(201)).body.data;
    const { id } = original;
    const provider = original.recipientData.provider;
    const initial = (await customerDetail(id).expect(200)).body.data;
    expect(initial.recipientData.provider).toEqual({
      ...provider,
      logoUrl: null,
    });
    expect(initial.bill).toBeNull();
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: { logoStorageKey: logoKey },
    });
    const catalog = (
      await http()
        .get('/remittance/providers')
        .auth(tokens[0], { type: 'bearer' })
        .expect(200)
    ).body.data;
    const logoUrl =
      'https://cdn.example.test/remittance-providers/initial%20logo.webp';
    expect(catalog).toContainEqual(
      expect.objectContaining({ id: providerId, logoUrl }),
    );
    const pending = await customerDetail(id).expect(200);
    expect(pending.body.data.recipientData.provider).toEqual({
      ...provider,
      logoUrl,
    });
    expect(pending.text).not.toMatch(/storageKey/i);
    await complete(id);
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: { isActive: false, name: 'Renamed before approval' },
    });
    await post().expect(400);
    const stale = await decision(id, 'approve', { expectedVersion: 1 }).expect(
      409,
    );
    expect(stale.body.error.code).toBe('REMITTANCE_REQUEST_VERSION_CONFLICT');
    const approved = (
      await decision(id, 'approve', { expectedVersion: 2 }).expect(200)
    ).body.data;
    const expiresAt = new Date(reviewAt.getTime() + 86_400_000);
    expect(approved).toMatchObject({
      status: 'APPROVED',
      customerStatus: 'WAITING_PAYMENT',
      version: 3,
      confirmedRate: '20.00',
      estimatedRate: '10.00',
      estimatedTotalPayableIdr: '501',
      activities: [
        { action: 'REQUEST_CREATED' },
        { action: 'REQUEST_UPDATED' },
        {
          action: 'REQUEST_APPROVED',
          metadata: { confirmedRate: '20.00', rateSource: 'confirmedRate' },
        },
      ],
      bill: {
        billNumber: /^BIL-[0-9A-F]{32}$/,
        status: 'AWAITING_PAYMENT',
        issuedAt: reviewAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        ratesRecordAt: reviewAt.toISOString(),
        receiveAmountCny: '0.05',
        confirmedRate: '20.00',
        adminFeeCny: '50.00',
        totalPayableIdr: '1001',
        version: 1,
        recipientSnapshot: {
          ...original.recipientData,
          fullName: 'Synthetic recipient',
        },
        resubmissionDueAt: null,
      },
    });
    expect(
      await db.remittanceBill.findFirst({ where: { requestId: id } }),
    ).toMatchObject({ issuedById: users[2] });
    const transactionRows = () =>
      Promise.all([
        db.remittanceRequest.findUniqueOrThrow({ where: { id } }),
        db.remittanceBill.findFirstOrThrow({ where: { requestId: id } }),
        db.remittanceActivityLog.findMany({
          where: { requestId: id },
          orderBy: { id: 'asc' },
        }),
      ]);
    const approvedRows = await transactionRows();
    const waiting = (await customerDetail(id).expect(200)).body.data;
    expect(waiting.recipientData.provider).toEqual({ ...provider, logoUrl });
    expect(waiting.bill.recipientSnapshot.provider).toEqual(provider);
    for (const [prefix, who] of [
      ['', 0],
      ['/crm', 2],
    ] as const) {
      await http()
        .get(`${prefix}/remittance/payment-bank-accounts`)
        .auth(tokens[who], { type: 'bearer' })
        .expect(200);
    }
    expect(await transactionRows()).toEqual(approvedRows);
    await quote('30.00');
    await db.remittanceService.update({
      where: { id: serviceId },
      data: { phone: 'changed', fullName: 'changed' },
    });
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: {
        name: 'Renamed after approval',
        code: `renamed-${randomUUID()}`,
        category: 'PLATFORM',
        logoStorageKey: latestLogoKey,
      },
    });
    await customerDetail(id, 1).expect(404);
    expect((await post(originalInput, key).expect(201)).body.data).toEqual(
      original,
    );
    for (const delta of [-1, 0, 1]) {
      const now = new Date(expiresAt.getTime() + delta);
      reviewClock.now.mockReturnValue(now);
      const status = delta < 0 ? 'WAITING_PAYMENT' : 'EXPIRED';
      const response = await customerDetail(id).expect(200);
      const customer = response.body.data;
      const latestProvider = {
        ...provider,
        logoUrl:
          'https://cdn.example.test/remittance-providers/latest%20logo.webp',
      };
      expect(customer.recipientData.provider).toEqual(latestProvider);
      expect(customer.bill.recipientSnapshot.provider).toEqual(provider);
      expect(response.text).not.toMatch(/storageKey/i);
      expect(customer).toMatchObject({
        status: 'APPROVED',
        customerStatus: status,
        serverTime: now.toISOString(),
        availableActions:
          delta < 0
            ? ['CANCEL', 'SUBMIT_PAYMENT']
            : ['CANCEL', 'REOPEN_REVIEW'],
        bill: {
          ...approved.bill,
          status: delta < 0 ? 'AWAITING_PAYMENT' : 'EXPIRED',
          paymentDueAt: delta < 0 ? expiresAt.toISOString() : null,
        },
      });
      expect(customer).not.toHaveProperty('activities');
      const crm = (await crmDetail(id).expect(200)).body.data;
      expect(crm.customerStatus).toBe(status);
      expect(crm.recipientData.provider).toEqual(latestProvider);
      for (const filter of ['WAITING_PAYMENT', 'EXPIRED']) {
        const list = (
          await http()
            .get(path)
            .query({ status: 'APPROVED', customerStatus: filter })
            .auth(tokens[0], { type: 'bearer' })
            .expect(200)
        ).body.data;
        expect(list.pagination.total).toBe(filter === status ? 1 : 0);
        if (filter === status) {
          expect(list.items[0]).toMatchObject({
            id,
            customerStatus: status,
            bill: { billNumber: approved.bill.billNumber },
          });
          expect(list.items[0].bill).not.toHaveProperty('recipientSnapshot');
        }
      }
    }
    expect(
      (await save(id, { expectedVersion: 3, confirmedRate: '1' }).expect(409))
        .body.error.code,
    ).toBe('REMITTANCE_REQUEST_NOT_PENDING');
    expect(await transactionRows()).toEqual(approvedRows);
    await db.remittanceProvider.update({
      where: { id: providerId },
      data: { code: provider.code, category: provider.category },
    });
    const repeated = await decision(id, 'approve', {
      expectedVersion: 3,
    }).expect(409);
    expect(repeated.body.error.code).toBe('REMITTANCE_REQUEST_NOT_PENDING');
    await decision(id, 'cancel', {
      expectedVersion: 3,
      reason: 'Not pending',
    }).expect(409);
  });

  it('serializes approval by two CRM actors and returns a conflict for the losing version', async () => {
    await db.remittanceService.update({
      where: { id: serviceId },
      data: { fullName: 'Synthetic recipient' },
    });
    const { id } = (await post().expect(201)).body.data;
    const results = await Promise.all(
      [2, 4].map((who) => decision(id, 'approve', { expectedVersion: 1 }, who)),
    );
    expect(
      results.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    expect(
      results.find((result) => result.status === 409)?.body.error.code,
    ).toBe('REMITTANCE_REQUEST_VERSION_CONFLICT');
    expect(await db.remittanceBill.count({ where: { requestId: id } })).toBe(1);
    expect(
      await db.remittanceActivityLog.count({
        where: { requestId: id, action: 'REQUEST_APPROVED' },
      }),
    ).toBe(1);
  });

  it('rolls back the Bill, fallback rate, approval version and recipient edits when writing activity fails', async () => {
    await db.remittanceService.update({
      where: { id: serviceId },
      data: { fullName: 'Synthetic recipient' },
    });
    const { id } = (await post().expect(201)).body.data;
    const origin = await db.remittanceService.findUnique({
      where: { id: serviceId },
    });
    const before = (await crmDetail(id).expect(200)).body.data;
    expect(before.confirmedRate).toBeNull();
    await db.$executeRaw`ALTER TABLE "RemittanceActivityLog" ADD CONSTRAINT "remittance_test_reject_review" CHECK (action NOT IN ('REQUEST_APPROVED', 'REQUEST_UPDATED')) NOT VALID`;
    try {
      await decision(id, 'approve', { expectedVersion: 1 }).expect(500);
      await save(id, {
        expectedVersion: 1,
        accountIdentifier: 'rolled-back',
      }).expect(500);
      expect((await crmDetail(id).expect(200)).body.data).toEqual(before);
      expect(
        await db.remittanceService.findUnique({ where: { id: serviceId } }),
      ).toEqual(origin);
      expect(await db.remittanceBill.count({ where: { requestId: id } })).toBe(
        0,
      );
    } finally {
      await db.$executeRaw`ALTER TABLE "RemittanceActivityLog" DROP CONSTRAINT "remittance_test_reject_review"`;
    }
    await decision(id, 'approve', { expectedVersion: 1 }).expect(200);
  });

  it('guards review actions and preserves legacy cancellation without a Bill', async () => {
    const key = randomUUID();
    const original = (await post(input(), key).expect(201)).body.data;
    const { id } = original;
    for (const who of [0, 3]) {
      await save(id, { expectedVersion: 1 }, who).expect(403);
      await decision(id, 'approve', { expectedVersion: 1 }, who).expect(403);
      await decision(
        id,
        'cancel',
        { expectedVersion: 1, reason: 'Test' },
        who,
      ).expect(403);
    }
    await http()
      .post(`${crmPath}/${id}/cancel`)
      .send({ expectedVersion: 1, reason: 'Test' })
      .expect(401);
    await decision(id, 'cancel', { expectedVersion: 1 }).expect(400);
    await decision(id, 'cancel', { expectedVersion: 1, reason: '   ' }).expect(
      400,
    );
    await decision(id, 'cancel', { expectedVersion: 2, reason: 'Stale' })
      .expect(409)
      .expect(({ body }) =>
        expect(body.error.code).toBe('REMITTANCE_REQUEST_VERSION_CONFLICT'),
      );
    await http()
      .post(`${crmPath}/${id}/cancel`)
      .auth(tokens[2], { type: 'bearer' })
      .set('Idempotency-Key', 'not a valid key')
      .send({ expectedVersion: 1, reason: 'Test' })
      .expect(400)
      .expect(({ body }) =>
        expect(body.error.fields['Idempotency-Key']).toEqual([
          'INVALID_FORMAT',
        ]),
      );
    expect((await customerDetail(id).expect(200)).body.data).toMatchObject(
      original,
    );
    const cancelled = (
      await decision(id, 'cancel', {
        expectedVersion: 1,
        reason: '  Destination unverifiable  ',
      }).expect(200)
    ).body.data;
    expect(cancelled).toMatchObject({
      status: 'CANCELLED',
      version: 2,
      cancelledById: users[2],
      activities: [
        { action: 'REQUEST_CREATED' },
        {
          action: 'REQUEST_CANCELLED',
          actorId: users[2],
          metadata: { reason: 'Destination unverifiable' },
        },
      ],
    });
    const customer = (await customerDetail(id).expect(200)).body.data;
    expect(customer).toMatchObject({
      status: 'CANCELLED',
      customerStatus: 'CANCELLED',
      bill: null,
      cancellationReason: 'Destination unverifiable',
      cancelledAt: reviewAt.toISOString(),
    });
    expect(customer).not.toHaveProperty('cancelledById');
    await customerDetail(id, 1).expect(404);
    expect(await db.remittanceBill.count({ where: { requestId: id } })).toBe(0);
    expect((await post(input(), key).expect(201)).body.data).toEqual(original);
    await decision(id, 'cancel', {
      expectedVersion: 2,
      reason: 'Again',
    }).expect(409);
  });

  it.each([undefined, 'false'] as const)(
    'connects saved service, quote, CS approval and manual payout with obsolete flags %s',
    async (flagValue) => {
      for (const flag of [
        'REMITTANCE_REVIEW_ENABLED',
        'REMITTANCE_PAYMENT_SUBMIT_ENABLED',
        'REMITTANCE_PAYMENT_REVIEW_ENABLED',
        'REMITTANCE_PAYOUT_ENABLED',
      ])
        vi.stubEnv(flag, flagValue);
      vi.stubEnv('SPACES_REMITTANCE_PREFIX', 'remittance/development');
      const auth = (who: number) => ({
        Authorization: `Bearer ${tokens[who]}`,
      });
      const service = (
        await http()
          .post('/remittance/services')
          .set(auth(0))
          .send({
            providerId,
            accountIdentifier: '000-FIXTURE',
            phone: '+86 0000',
          })
          .expect(201)
      ).body.data;
      const quote = (await http().get('/rmb-rate').expect(200)).body.data;
      const submitted = (
        await post(
          input({
            serviceId: service.id,
            snapshotVersion: quote.snapshotVersion,
          }),
        ).expect(201)
      ).body.data;
      const corrected = (await complete(submitted.id)).body.data;
      const approved = (
        await decision(submitted.id, 'approve', {
          expectedVersion: corrected.version,
        }).expect(200)
      ).body.data;
      const { bill } = approved;
      await decision(submitted.id, 'cancel', {
        expectedVersion: approved.version,
        reason: 'Missing key on an approved Request',
      })
        .expect(409)
        .expect(({ body }) =>
          expect(body.error.code).toBe('REMITTANCE_REQUEST_NOT_PENDING'),
        );
      expect(bill).toMatchObject({
        totalPayableIdr: '1001',
        recipientSnapshot: {
          accountIdentifier: '000-FIXTURE',
          fullName: 'Synthetic recipient',
        },
      });
      expect(
        (await customerDetail(submitted.id).expect(200)).body.data
          .availableActions,
      ).toContain('SUBMIT_PAYMENT');
      const account = await db.paymentBankAccount.create({
        data: {
          bankName: 'Fixture bank',
          accountNumber: '00001111',
          accountHolderName: 'Fixture company',
        },
      });
      const png = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#fff' },
      })
        .png()
        .toBuffer();
      try {
        const payment = (
          await http()
            .post(`/remittance/bills/${bill.id}/payments`)
            .set(auth(0))
            .set('Idempotency-Key', randomUUID())
            .field('paymentBankAccountId', account.id)
            .attach('proofs', png, 'payment.png')
            .expect(201)
        ).body.data;
        const pending = (await crmDetail(submitted.id).expect(200)).body.data
          .bill.payments[0];
        expect(pending.availableActions).toEqual([
          'VERIFY_PAYMENT',
          'REJECT_PAYMENT',
        ]);
        await http()
          .post(`/crm/remittance/payments/${payment.id}/verify`)
          .set(auth(2))
          .set('Idempotency-Key', randomUUID())
          .send({
            expectedVersion: pending.version,
            submissionNo: pending.submissionNo,
            verifiedAmountIdr: bill.totalPayableIdr,
          })
          .expect(200);
        const paid = (await crmDetail(submitted.id).expect(200)).body.data;
        expect(paid).toMatchObject({
          customerStatus: 'PROCESSING',
          bill: { status: 'PAID', payoutAttempts: [] },
        });
        const attempt = (
          await http()
            .post(`/crm/remittance/bills/${bill.id}/payout-attempts`)
            .set(auth(2))
            .set('Idempotency-Key', randomUUID())
            .send({ expectedVersion: paid.bill.version })
            .expect(201)
        ).body.data;
        expect(attempt.recipientSnapshot).toEqual(bill.recipientSnapshot);
        await http()
          .post(`/crm/remittance/payout-attempts/${attempt.id}/succeed`)
          .set(auth(2))
          .set('Idempotency-Key', randomUUID())
          .field('expectedVersion', String(attempt.version))
          .field('transferReference', 'FIXTURE-OUT')
          .attach('proofs', png, 'payout.png')
          .expect(200);
        expect(
          (await customerDetail(submitted.id).expect(200)).body.data,
        ).toMatchObject({
          reference: submitted.reference,
          status: 'APPROVED',
          customerStatus: 'SUCCESS',
          bill: {
            id: bill.id,
            status: 'PAID',
            paymentSummary: { verifiedTotalIdr: '1001', remainingIdr: '0' },
            refundSummary: { remainingIdr: '0' },
          },
        });
        const docs = (
          await http()
            .get(`${path}/${submitted.id}/documents`)
            .set(auth(0))
            .expect(200)
        ).body.data;
        expect(docs).toHaveLength(2);
        expect(docs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              direction: 'CUSTOMER_TO_COMPANY',
              paymentId: payment.id,
            }),
            expect.objectContaining({
              direction: 'COMPANY_TO_RECIPIENT',
              payoutAttemptId: attempt.id,
            }),
          ]),
        );
      } finally {
        await cleanup();
        await db.paymentBankAccount.delete({ where: { id: account.id } });
      }
    },
  );

  it('documents read, submit and all review operations, Bearer permissions, filters, and the required header', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    const statuses = [
      'PENDING_REVIEW',
      'WAITING_PAYMENT',
      'WAITING_PAYMENT_REVIEW',
      'PROCESSING',
      'NEEDS_ACTION',
      'SUCCESS',
      'EXPIRED',
      'CANCELLED',
    ];
    const resolve = (ref: string) =>
      body.components.schemas[ref.split('/').at(-1)!];
    const documentedStatus = (ref: string) => {
      const property = resolve(ref).properties.customerStatus;
      expect(property.enum).toEqual(statuses);
      expect(property.example).toBe('WAITING_PAYMENT_REVIEW');
    };
    for (const prefix of [path, crmPath]) {
      const data =
        body.paths[`${prefix}/{id}`].get.responses['200'].content[
          'application/json'
        ].schema.properties.data;
      documentedStatus(data.$ref);
      const list = body.paths[prefix].get;
      expect(list.parameters).toContainEqual(
        expect.objectContaining({
          name: 'customerStatus',
          in: 'query',
          schema: expect.objectContaining({ enum: statuses }),
        }),
      );
      const listData =
        list.responses['200'].content['application/json'].schema.properties
          .data;
      documentedStatus(resolve(listData.$ref).properties.items.items.$ref);
      const recipient = resolve(
        resolve(data.$ref).properties.recipientData.$ref,
      );
      const provider = recipient.properties.provider;
      expect(recipient.required).toContain('provider');
      expect(provider.nullable).toBe(true);
      const schema = resolve(provider.allOf[0].$ref);
      expect(schema.required).toEqual(
        expect.arrayContaining(['id', 'code', 'name', 'category', 'logoUrl']),
      );
      expect(schema.properties.logoUrl).toMatchObject({
        type: 'string',
        format: 'uri',
        nullable: true,
      });
      expect(Object.keys(schema.properties).sort()).toEqual([
        'category',
        'code',
        'id',
        'logoUrl',
        'name',
      ]);
    }
    documentedStatus(
      body.paths[`${crmPath}/{id}`].patch.responses['200'].content[
        'application/json'
      ].schema.properties.data.$ref,
    );
    for (const [url, method, code] of [
      [path, 'post', '201'],
      [path, 'get', '200'],
      [`${path}/{id}`, 'get', '200'],
      [crmPath, 'get', '200'],
      [`${crmPath}/{id}`, 'get', '200'],
      [`${crmPath}/{id}`, 'patch', '200'],
      [`${crmPath}/{id}/approve`, 'post', '200'],
      [`${crmPath}/{id}/cancel`, 'post', '200'],
    ] as const) {
      const operation = body.paths[url][method];
      expect(operation.security).toContainEqual({ bearer: [] });
      expect(
        operation.responses[code].content['application/json'].schema.required,
      ).toEqual(['request_id', 'data']);
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining(['400', '401', '403']),
      );
    }
    expect(body.paths[path].post.parameters).toContainEqual(
      expect.objectContaining({
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
      }),
    );
    expect(body.paths[`${crmPath}/{id}/cancel`].post.parameters).toContainEqual(
      expect.objectContaining({ name: 'Idempotency-Key', required: false }),
    );
    expect(Object.keys(body.paths[path].post.responses)).toEqual(
      expect.arrayContaining(['409', '503']),
    );
    expect(body.paths[crmPath].get.parameters).toContainEqual(
      expect.objectContaining({ name: 'providerId' }),
    );
  });
});
