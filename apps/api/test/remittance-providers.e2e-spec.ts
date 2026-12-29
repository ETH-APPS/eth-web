import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureHttp } from '../src/http/configure-http.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

const customerPath = '/remittance/providers';
const crmPath = '/crm/remittance/providers';
const initialProviders = [
  ['alipay', 'Alipay', 'E_WALLET', 10],
  ['bank-of-china', 'Bank of China', 'BANK', 20],
  ['wechat-pay', 'WeChat Pay', 'E_WALLET', 30],
  ['alibaba', 'Alibaba', 'PLATFORM', 40],
  ['1688', '1688', 'PLATFORM', 50],
  ['taobao', 'Taobao', 'PLATFORM', 60],
] as const;

describe('Remittance provider API', () => {
  let app: NestExpressApplication;
  let db: PrismaService;
  let baseUrl: string;
  const key = randomUUID();
  const userIds: string[] = [];
  const customerAuth = { Authorization: '' };
  const crmAuth = { Authorization: '' };
  const staffAuth = { Authorization: '' };
  const input = { code: `a-${key}`, name: 'Test provider', category: 'BANK' };
  const secondCode = `z-${key}`;
  const http = () => request(baseUrl);

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('API tests require a dedicated *_test database');
    }
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    await configureLogging(app);
    configureHttp(app);
    setupApiDocs(app);
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    db = app.get(PrismaService);

    const password = 'remittance-test-password';
    const passwordHash = await hashPassword(password);
    for (const [role, grantCrm, headers] of [
      ['CUSTOMER', false, customerAuth],
      ['STAFF', true, crmAuth],
      ['STAFF', false, staffAuth],
    ] as const) {
      const user = await db.user.create({
        data: {
          email: `remittance-${role.toLowerCase()}-${grantCrm}-${key}@example.test`,
          firstName: 'Remittance test',
          passwordHash,
          role,
          ...(grantCrm && {
            permissionGrants: { create: { permission: 'CRM_ACCESS' } },
          }),
        },
      });
      userIds.push(user.id);
      const login = await http()
        .post('/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      headers.Authorization = `Bearer ${login.body.data.accessToken}`;
    }
  });

  afterEach(async () => {
    await db?.remittanceProvider.deleteMany({
      where: { code: { in: [input.code, secondCode] } },
    });
  });

  afterAll(async () => {
    try {
      await db?.refreshSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await db?.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await app?.close();
    }
  });

  it('migrates exactly six active providers and reseeds without overwriting any settings', async () => {
    const initial = await http()
      .get(customerPath)
      .set(customerAuth)
      .expect(200);
    expect(initial.body.request_id).toBeTruthy();
    expect(initial.body.data).toEqual(
      initialProviders.map(([code, name, category, sortOrder]) =>
        expect.objectContaining({
          code,
          name,
          category,
          sortOrder,
          isActive: true,
        }),
      ),
    );
    const seedSql = await readFile(
      new URL(
        '../prisma/migrations/20261228120100_seed_remittance_providers/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    const rollback = new Error('Roll back seed fixture changes');
    await expect(
      db.$transaction(async (tx) => {
        await tx.remittanceProvider.update({
          where: { code: 'alipay' },
          data: {
            isActive: false,
            name: 'Edited Alipay',
            category: 'PLATFORM',
            sortOrder: 123,
          },
        });
        const before = await tx.remittanceProvider.findMany({
          orderBy: { code: 'asc' },
        });
        // Replay the exact production seed statement, not an equivalent test implementation.
        await tx.$executeRawUnsafe(seedSql);
        expect(before).toHaveLength(6);
        expect(
          await tx.remittanceProvider.findMany({ orderBy: { code: 'asc' } }),
        ).toEqual(before);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('creates, edits, deactivates and reactivates; both lists break ties by code', async () => {
    const second = await http()
      .post(crmPath)
      .set(crmAuth)
      .send({ ...input, code: secondCode, sortOrder: 1 })
      .expect(201);
    const created = await http()
      .post(crmPath)
      .set(crmAuth)
      .send(input)
      .expect(201);
    expect(created.body.data).toMatchObject({
      ...input,
      isActive: true,
      sortOrder: 0,
    });
    const path = `${crmPath}/${created.body.data.id}`;

    const changed = await http()
      .patch(path)
      .set(crmAuth)
      .send({
        name: '  Test wallet  ',
        category: 'E_WALLET',
        sortOrder: 1,
        isActive: false,
      })
      .expect(200);
    expect(changed.body.data).toMatchObject({
      id: created.body.data.id,
      code: input.code,
      name: 'Test wallet',
      category: 'E_WALLET',
      sortOrder: 1,
      isActive: false,
      createdAt: created.body.data.createdAt,
    });
    const customer = await http()
      .get(customerPath)
      .set(customerAuth)
      .expect(200);
    expect(customer.body.data).toEqual([
      second.body.data,
      ...initialProviders.map(([code]) =>
        expect.objectContaining({ code, isActive: true }),
      ),
    ]);
    const crm = await http().get(crmPath).set(crmAuth).expect(200);
    expect(crm.body.data).toEqual([changed.body.data, ...customer.body.data]);

    const reactivated = await http()
      .patch(path)
      .set(crmAuth)
      .send({ isActive: true })
      .expect(200);
    expect(reactivated.body.data).toMatchObject({
      code: input.code,
      name: 'Test wallet',
      category: 'E_WALLET',
      sortOrder: 1,
      isActive: true,
    });
    const visible = await http()
      .get(customerPath)
      .set(customerAuth)
      .expect(200);
    expect(visible.body.data).toEqual([
      reactivated.body.data,
      ...customer.body.data,
    ]);
  });

  it.each([
    ['code', 'Bad Code'],
    ['name', '   '],
    ['category', 'WALLET'],
    ['isActive', 'false'],
    ['sortOrder', 1.5],
    ['sortOrder', 2_147_483_648],
    ['logo', 'unexpected'],
  ])('rejects invalid create field %s (%s)', async (field, value) => {
    const response = await http()
      .post(crmPath)
      .set(crmAuth)
      .send({ ...input, [field]: value })
      .expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields[field]).not.toHaveLength(0);
    expect(
      await db.remittanceProvider.count({ where: { code: input.code } }),
    ).toBe(0);
  });

  it('rejects null and code changes on PATCH without modifying the provider', async () => {
    const created = await http()
      .post(crmPath)
      .set(crmAuth)
      .send(input)
      .expect(201);
    const id: string = created.body.data.id;
    for (const [field, value, code] of [
      ['code', 'replacement', 'UNKNOWN_FIELD'],
      ['category', 'WALLET', 'ENUM_VALUE'],
      ['category', null, 'REQUIRED'],
      ['isActive', null, 'REQUIRED'],
      ['sortOrder', null, 'REQUIRED'],
    ] as const) {
      const response = await http()
        .patch(`${crmPath}/${id}`)
        .set(crmAuth)
        .send({ [field]: value })
        .expect(400);
      expect(response.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        fields: { [field]: [code] },
      });
    }
    expect(
      await db.remittanceProvider.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ ...input, isActive: true, sortOrder: 0 });
  });

  it('rejects duplicate provider codes without replacing or adding a row', async () => {
    const created = await http()
      .post(crmPath)
      .set(crmAuth)
      .send(input)
      .expect(201);
    const duplicate = await http()
      .post(crmPath)
      .set(crmAuth)
      .send({ ...input, name: 'Should not replace' })
      .expect(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
    const rows = await db.remittanceProvider.findMany({
      where: { code: input.code },
    });
    expect(rows).toEqual([
      expect.objectContaining({ id: created.body.data.id, ...input }),
    ]);
  });

  it('requires login on all routes and CRM permission on all management operations', async () => {
    const id = randomUUID();
    const crmCalls = () => [
      http().get(crmPath),
      http().post(crmPath).send(input),
      http().patch(`${crmPath}/${id}`).send({ isActive: false }),
    ];
    for (const call of [http().get(customerPath), ...crmCalls()]) {
      const response = await call.expect(401);
      expect(response.body.error.code).toBe('UNAUTHORIZED');
    }
    for (const headers of [customerAuth, staffAuth]) {
      for (const call of crmCalls()) {
        const response = await call.set(headers).expect(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
      }
    }
    await http().get(customerPath).set(crmAuth).expect(403);
  });

  it('distinguishes invalid UUIDs from missing providers and uses the existing error envelope', async () => {
    await http()
      .patch(`${crmPath}/not-a-uuid`)
      .set(crmAuth)
      .send({ isActive: false })
      .expect(400);
    const missing = await http()
      .patch(`${crmPath}/${randomUUID()}`)
      .set(crmAuth)
      .send({ isActive: false })
      .expect(404);
    expect(missing.body).toEqual({
      request_id: expect.any(String),
      error: { code: 'NOT_FOUND', message: 'Remittance provider not found' },
    });
  });

  it('documents Bearer auth, success envelopes and errors on the existing OpenAPI paths', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    for (const [path, method, status, errors] of [
      [customerPath, 'get', '200', ['401', '403']],
      [crmPath, 'get', '200', ['401', '403']],
      [crmPath, 'post', '201', ['400', '401', '403', '409']],
      [`${crmPath}/{id}`, 'patch', '200', ['400', '401', '403', '404']],
    ] as const) {
      const operation = body.paths[path][method];
      expect(operation.security).toContainEqual({ bearer: [] });
      expect(
        operation.responses[status].content['application/json'].schema.required,
      ).toEqual(['request_id', 'data']);
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining([...errors]),
      );
      if (method !== 'get')
        expect(
          operation.requestBody.content['application/json'].schema.$ref,
        ).toBeTruthy();
    }
    expect(
      body.components.schemas.UpdateRemittanceProviderDto.properties,
    ).not.toHaveProperty('code');
  });
});
