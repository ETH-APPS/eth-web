import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureHttp } from '../src/http/configure-http.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';
import { RmbRateProvider } from '../src/rmb-rate/rmb-rate-provider.js';

const customerPath = '/remittance/payment-bank-accounts';
const crmPath = `/crm${customerPath}`;

describe('Payment bank account API', () => {
  let app: NestExpressApplication;
  let db: PrismaService;
  let baseUrl: string;
  const userIds: string[] = [];
  const customer = { Authorization: '' };
  const crm = { Authorization: '' };
  const staff = { Authorization: '' };
  const fetchRate = vi.fn();
  const marker = randomUUID();
  const input = {
    bankName: `Fixture Bank ${marker}`,
    accountNumber: '000-FIXTURE-01',
    accountHolderName: 'Synthetic Company',
  };
  const http = () => request(baseUrl);
  const create = (body: object = input) =>
    http().post(crmPath).set(crm).send(body);
  const patch = (id: string, body: object) =>
    http().patch(`${crmPath}/${id}`).set(crm).send(body);

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RmbRateProvider)
      .useValue({ fetchRate })
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    await configureLogging(app);
    configureHttp(app);
    setupApiDocs(app);
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    db = app.get(PrismaService);
    const password = 'synthetic-bank-account-test-password';
    const passwordHash = await hashPassword(password);
    for (const [role, granted, auth] of [
      ['CUSTOMER', false, customer],
      ['STAFF', true, crm],
      ['STAFF', false, staff],
    ] as const) {
      const user = await db.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          firstName: 'Synthetic user',
          passwordHash,
          role,
          ...(granted && {
            permissionGrants: { create: { permission: 'CRM_ACCESS' } },
          }),
        },
      });
      userIds.push(user.id);
      const login = await http()
        .post('/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      auth.Authorization = `Bearer ${login.body.data.accessToken}`;
    }
  });

  beforeEach(() => {
    vi.stubEnv('REMITTANCE_REVIEW_ENABLED', 'false');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await db?.paymentBankAccount.deleteMany({
      where: {
        accountHolderName: {
          in: [input.accountHolderName, `Updated ${marker}`, 'H'.repeat(180)],
        },
        bankName: {
          in: [input.bankName, `Earlier ${marker}`, 'B'.repeat(120)],
        },
      },
    });
  });

  afterAll(async () => {
    try {
      await db?.refreshSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await db?.user.deleteMany({ where: { id: { in: userIds } } });
      expect(fetchRate).not.toHaveBeenCalled();
    } finally {
      await app?.close();
    }
  });

  it('creates and lists multiple active accounts at the same bank and sorts ties by ID', async () => {
    const first = await create({
      bankName: ` ${input.bankName} `,
      accountNumber: ` ${input.accountNumber} `,
      accountHolderName: ` ${input.accountHolderName} `,
    })
      .expect(201)
      .expect('cache-control', 'no-store');
    expect(first.body).toEqual({
      request_id: expect.any(String),
      data: {
        ...input,
        id: expect.any(String),
        isActive: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
    const second = (
      await create({ ...input, accountNumber: '000002' }).expect(201)
    ).body.data;
    const earlier = (
      await create({ ...input, bankName: `Earlier ${marker}` }).expect(201)
    ).body.data;
    const ids: string[] = [first.body.data.id, second.id];
    await db.paymentBankAccount.updateMany({
      where: { id: { in: ids } },
      data: { createdAt: new Date(first.body.data.createdAt) },
    });
    for (const [path, auth] of [
      [customerPath, customer],
      [crmPath, crm],
    ] as const) {
      const list = await http()
        .get(path)
        .set(auth)
        .expect(200)
        .expect('cache-control', 'no-store');
      expect(list.body.request_id).toEqual(expect.any(String));
      expect(list.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ...input,
            id: first.body.data.id,
            isActive: true,
          }),
          expect.objectContaining({
            id: second.id,
            isActive: true,
            accountNumber: '000002',
          }),
        ]),
      );
      expect(
        list.body.data.map((account: { id: string }) => account.id),
      ).toEqual([earlier.id, ...ids.sort((a, b) => a.localeCompare(b))]);
    }
  });

  it('preserves omitted fields on PATCH, hides inactive accounts from customers, and reactivates them', async () => {
    const active = (await create().expect(201)).body.data;
    const inactive = (
      await create({
        ...input,
        accountNumber: '000003',
        isActive: false,
      }).expect(201)
    ).body.data;
    expect(inactive.isActive).toBe(false);
    const changed = await patch(active.id, {
      isActive: false,
      accountHolderName: ` Updated ${marker} `,
    })
      .expect(200)
      .expect('cache-control', 'no-store');
    expect(changed.body.data).toMatchObject({
      id: active.id,
      bankName: input.bankName,
      accountNumber: input.accountNumber,
      accountHolderName: `Updated ${marker}`,
      isActive: false,
      createdAt: active.createdAt,
    });
    expect(
      (await http().get(customerPath).set(customer).expect(200)).body.data,
    ).toEqual([]);
    expect((await http().get(crmPath).set(crm).expect(200)).body.data).toEqual(
      expect.arrayContaining([changed.body.data, inactive]),
    );
    const edited = await patch(active.id, {
      accountNumber: ' 000004-A ',
    }).expect(200);
    expect(edited.body.data).toMatchObject({
      accountNumber: '000004-A',
      isActive: false,
    });
    const reactivated = (await patch(active.id, { isActive: true }).expect(200))
      .body.data;
    expect(
      (await http().get(customerPath).set(customer).expect(200)).body.data,
    ).toEqual([reactivated]);
  });

  it('rejects invalid create and patch fields with the existing validation envelope', async () => {
    const saved = (await create().expect(201)).body.data;
    const invalid = [
      ['bankName', ' \t '],
      ['accountNumber', '   '],
      ['accountHolderName', '   '],
      ['bankName', null],
      ['accountNumber', null],
      ['accountHolderName', null],
      ['isActive', null],
      ['bankName', 7],
      ['accountNumber', 123],
      ['accountHolderName', {}],
      ['isActive', 'false'],
      ['isActive', 0],
      ['bankName', 'B'.repeat(121)],
      ['accountNumber', '1'.repeat(65)],
      ['accountHolderName', 'H'.repeat(181)],
      ['accountNumber', '0\u0000X'],
      ['defaultAccount', true],
    ] as const;
    for (const [field, value] of invalid) {
      for (const call of [
        create({ ...input, [field]: value }),
        patch(saved.id, { [field]: value }),
      ]) {
        const result = await call.expect(400);
        expect(result.body).toMatchObject({
          request_id: expect.any(String),
          error: {
            code: 'VALIDATION_ERROR',
            fields: { [field]: expect.any(Array) },
          },
        });
      }
    }
    const missing = await create({}).expect(400);
    expect(Object.keys(missing.body.error.fields).sort()).toEqual([
      'accountHolderName',
      'accountNumber',
      'bankName',
    ]);
    expect(await db.paymentBankAccount.count()).toBe(1);
    expect((await http().get(crmPath).set(crm).expect(200)).body.data).toEqual([
      saved,
    ]);
    await create({
      bankName: 'B'.repeat(120),
      accountNumber: '0'.repeat(64),
      accountHolderName: 'H'.repeat(180),
    }).expect(201);
  });

  it('requires authentication and CRM_ACCESS, validates IDs, and has no delete route', async () => {
    await http().get(customerPath).expect(401);
    await http().get(customerPath).set(staff).expect(403);
    const id = randomUUID();
    for (const [auth, status] of [
      [{}, 401],
      [customer, 403],
      [staff, 403],
    ] as const) {
      await http().get(crmPath).set(auth).expect(status);
      await http().post(crmPath).set(auth).send(input).expect(status);
      await http()
        .patch(`${crmPath}/${id}`)
        .set(auth)
        .send({ isActive: false })
        .expect(status);
    }
    await patch('not-a-uuid', { isActive: false }).expect(400);
    const missing = await patch(id, { isActive: false }).expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    await http().delete(`${crmPath}/${id}`).set(crm).expect(404);
  });

  it('documents all four routes and their response arrays, auth, input, and error contracts', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    for (const [url, method, code, errors] of [
      [customerPath, 'get', '200', ['401', '403']],
      [crmPath, 'get', '200', ['401', '403']],
      [crmPath, 'post', '201', ['400', '401', '403']],
      [`${crmPath}/{id}`, 'patch', '200', ['400', '401', '403', '404']],
    ] as const) {
      const operation = body.paths[url][method];
      expect(operation.security).toContainEqual({ bearer: [] });
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining([...errors]),
      );
      const schema =
        operation.responses[code].content['application/json'].schema;
      expect(schema.required).toEqual(['request_id', 'data']);
      if (method === 'get') {
        expect(schema.properties.data.type).toBe('array');
        expect(operation.description).toContain(
          'bankName ASC, createdAt ASC, then id ASC',
        );
      } else {
        expect(operation.requestBody.required).toBe(true);
      }
    }
    const schemas = body.components.schemas;
    expect(schemas.CreatePaymentBankAccountDto.required).toEqual([
      'bankName',
      'accountNumber',
      'accountHolderName',
    ]);
    expect(
      schemas.CreatePaymentBankAccountDto.properties.accountNumber,
    ).toMatchObject({ type: 'string', maxLength: 64 });
    expect(schemas.UpdatePaymentBankAccountDto.required).toBeUndefined();
    expect(
      schemas.UpdatePaymentBankAccountDto.properties.isActive.default,
    ).toBeUndefined();
  });
});
