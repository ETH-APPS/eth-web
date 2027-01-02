import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureHttp } from '../src/http/configure-http.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

const path = '/remittance/services';

describe('Saved remittance service API', () => {
  let app: NestExpressApplication;
  let db: PrismaService;
  let baseUrl: string;
  const key = randomUUID();
  const userIds: string[] = [];
  const providerIds: string[] = [];
  const authA = { Authorization: '' };
  const authB = { Authorization: '' };
  const staffAuth = { Authorization: '' };
  const http = () => request(baseUrl);
  const payload = (providerId = providerIds[0]) => ({
    providerId,
    accountIdentifier: '  001-recipient@example.test  ',
    phone: '  +86 000 0000 0000  ',
  });
  const create = (input = {}, auth = authA) =>
    http()
      .post(path)
      .set(auth)
      .send({ ...payload(), ...input })
      .expect(201);
  const list = (auth = authA) => http().get(path).set(auth);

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

    const password = 'saved-recipient-test-password';
    const passwordHash = await hashPassword(password);
    for (const [index, auth] of [authA, authB, staffAuth].entries()) {
      const user = await db.user.create({
        data: {
          email: `saved-remittance-${key}-${index}@example.test`,
          firstName: 'Saved recipient fixture',
          passwordHash,
          role: auth === staffAuth ? 'STAFF' : 'CUSTOMER',
          ...(auth === staffAuth && {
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
    for (const [index, isActive] of [true, true, false].entries()) {
      const provider = await db.remittanceProvider.create({
        data: {
          code: `recipient-${key}-${index}`,
          name: `Test provider ${index}`,
          category: 'E_WALLET',
          isActive,
        },
      });
      providerIds.push(provider.id);
    }
  });

  afterEach(async () => {
    if (!db) return;
    await db.remittanceService.deleteMany({
      where: { customerId: { in: userIds } },
    });
    await db.remittanceProvider.updateMany({
      where: { id: providerIds[0] },
      data: { isActive: true },
    });
  });

  afterAll(async () => {
    try {
      await db?.refreshSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await db?.user.deleteMany({ where: { id: { in: userIds } } });
      await db?.remittanceProvider.deleteMany({
        where: { id: { in: providerIds } },
      });
    } finally {
      await app?.close();
    }
  });

  it('saves and reads two recipients on the same provider without converting account identifiers', async () => {
    const first = await create();
    const second = await create({
      ...payload(),
      accountIdentifier: '00001234',
      fullName: '  Example Name  ',
    });
    const { id } = first.body.data as { id: string };
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.body).toEqual({
      request_id: expect.any(String),
      data: {
        id: expect.any(String),
        providerId: providerIds[0],
        provider: {
          id: providerIds[0],
          code: `recipient-${key}-0`,
          name: 'Test provider 0',
          category: 'E_WALLET',
          isActive: true,
          supportedRecipientMethods: [],
          logoUrl: null,
        },
        accountIdentifier: '001-recipient@example.test',
        phone: '+86 000 0000 0000',
        fullName: null,
        recipientMethod: null,
        bankName: null,
        accountNumber: null,
        qrAssetId: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
    expect(
      await db.remittanceService.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ customerId: userIds[0] });
    expect(second.body.data).toMatchObject({
      accountIdentifier: '00001234',
      fullName: 'Example Name',
    });
    const result = await list().expect(200).expect('Cache-Control', 'no-store');
    expect(result.body.data).toEqual({
      items: [second.body.data, first.body.data],
      pagination: { page: 1, limit: 12, total: 2, totalPages: 1 },
    });
  });

  it('partially edits recipient fields and clears an optional name with null or blank', async () => {
    const saved = (await create({ fullName: 'Saved name' })).body.data;
    const patch = (input: object) =>
      http().patch(`${path}/${saved.id}`).set(authA).send(input).expect(200);
    const edited = await patch({ phone: '  +86 000 0000 0001  ' });
    expect(edited.headers['cache-control']).toBe('no-store');
    expect(edited.body.data).toEqual({
      ...saved,
      phone: '+86 000 0000 0001',
      updatedAt: expect.any(String),
    });
    for (const fullName of [null, '  \t ']) {
      await patch({ fullName: 'Saved name' });
      const cleared = await patch({ fullName });
      expect(cleared.body.data).toEqual({
        ...edited.body.data,
        fullName: null,
        updatedAt: expect.any(String),
      });
    }
    const present = await list().expect(200);
    expect(present.body.data.items).toEqual([
      expect.objectContaining({ id: saved.id, fullName: null }),
    ]);
  });

  it('isolates A and B, hides foreign IDs like missing ones, and rejects caller-supplied ownership', async () => {
    const a = (await create({ accountIdentifier: 'only-A' })).body.data;
    const b = (await create({ accountIdentifier: 'only-B' }, authB)).body.data;
    for (const [token, own, foreign] of [
      [authA, a, b],
      [authB, b, a],
    ] as const) {
      const result = await list(token).expect(200);
      expect(result.body.data.items).toEqual([own]);
      expect(result.body.data.pagination.total).toBe(1);
      const update = (id: string) =>
        http()
          .patch(`${path}/${id}`)
          .set(token)
          .send({ providerId: randomUUID(), phone: 'must not be written' })
          .expect(404);
      const missing = await update(randomUUID());
      const forbidden = await update(foreign.id);
      expect(forbidden.body).toEqual({
        request_id: expect.any(String),
        error: missing.body.error,
      });
      expect(forbidden.body.error).toEqual({
        code: 'NOT_FOUND',
        message: 'Remittance service not found',
      });
    }
    for (const call of [
      http()
        .post(path)
        .send({ ...payload(), customerId: userIds[1] }),
      http().patch(`${path}/${a.id}`).send({ customerId: userIds[1] }),
      list().query({ customerId: userIds[1] }),
    ]) {
      const rejected = await call.set(authA).expect(400);
      expect(rejected.body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        fields: { customerId: ['UNKNOWN_FIELD'] },
      });
    }
    expect((await list().expect(200)).body.data.items).toEqual([a]);
    expect((await list(authB).expect(200)).body.data.items).toEqual([b]);
  });

  it('rejects missing/inactive provider selections on create and change but keeps existing recipients editable', async () => {
    const saved = (await create()).body.data;
    const patch = (input: object) =>
      http().patch(`${path}/${saved.id}`).set(authA).send(input);
    for (const [providerId, code] of [
      [randomUUID(), 'INVALID_REFERENCE'],
      [providerIds[2], 'PROVIDER_INACTIVE'],
    ]) {
      for (const action of [
        http().post(path).set(authA).send(payload(providerId)),
        patch({ providerId, fullName: 'must not be stored' }),
      ]) {
        const failure = await action.expect(400);
        expect(failure.body.error).toMatchObject({
          code: 'VALIDATION_ERROR',
          fields: { providerId: [code] },
        });
      }
    }
    expect((await list().expect(200)).body.data.items).toEqual([saved]);

    await http()
      .patch(`/crm/remittance/providers/${providerIds[0]}`)
      .set(staffAuth)
      .send({ isActive: false })
      .expect(200);
    const after = await list().expect(200);
    expect(after.body.data.items).toEqual([
      { ...saved, provider: { ...saved.provider, isActive: false } },
    ]);
    const providers = await http()
      .get('/remittance/providers')
      .set(authA)
      .expect(200);
    expect(
      providers.body.data.map((provider: { id: string }) => provider.id),
    ).not.toContain(providerIds[0]);
    const changed = await patch({
      accountIdentifier: 'updated-recipient',
    }).expect(200);
    expect(changed.body.data).toMatchObject({
      providerId: providerIds[0],
      provider: { isActive: false },
      accountIdentifier: 'updated-recipient',
    });
    const same = await patch({
      providerId: providerIds[0].toUpperCase(),
      phone: '+86 000 0000 0002',
    }).expect(200);
    expect(same.body.data).toMatchObject({
      providerId: providerIds[0],
      provider: { isActive: false },
      phone: '+86 000 0000 0002',
    });
    const moved = await patch({ providerId: providerIds[1] }).expect(200);
    expect(moved.body.data).toMatchObject({
      providerId: providerIds[1],
      provider: { id: providerIds[1], isActive: true },
      accountIdentifier: 'updated-recipient',
    });
  });

  it('uses an owner-scoped count and stable pagination for equal timestamps', async () => {
    const one = (await create()).body.data;
    const two = (await create()).body.data;
    await create({}, authB);
    await db.remittanceService.updateMany({
      where: { id: { in: [one.id, two.id] } },
      data: { createdAt: new Date('2026-01-01T00:00:00Z') },
    });
    const ids = [one.id, two.id].sort((a: string, b: string) =>
      b.localeCompare(a),
    );
    for (const page of [1, 2, 3]) {
      const result = await list().query({ page, limit: 1 }).expect(200);
      expect(result.body.data.pagination).toEqual({
        page,
        limit: 1,
        total: 2,
        totalPages: 2,
      });
      expect(
        result.body.data.items.map((item: { id: string }) => item.id),
      ).toEqual(ids.slice(page - 1, page));
    }
    const empty = await db.remittanceService.deleteMany({
      where: { customerId: userIds[1] },
    });
    expect(empty.count).toBe(1);
    expect((await list(authB).expect(200)).body.data).toEqual({
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
    });
  });

  it('rejects invalid body fields and UUIDs with the existing error shapes', async () => {
    const saved = (await create()).body.data;
    for (const [field, value, code] of [
      ['accountIdentifier', '  \t ', 'REQUIRED'],
      ['phone', '   ', 'REQUIRED'],
      ['providerId', 'not-a-uuid', 'INVALID_VALUE'],
      ['accountIdentifier', 123, 'INVALID_TYPE'],
      ['phone', null, 'REQUIRED'],
      ['accountIdentifier', null, 'REQUIRED'],
      ['providerId', null, 'REQUIRED'],
      ['fullName', 123, 'INVALID_TYPE'],
      ['phone', 'x'.repeat(41), 'MAX_LENGTH'],
      ['fullName', 'x'.repeat(181), 'MAX_LENGTH'],
      ['accountIdentifier', 'x'.repeat(129), 'MAX_LENGTH'],
      ['accountIdentifier', 'a\u0000b', 'INVALID_FORMAT'],
      ['branchCode', 'unknown', 'UNKNOWN_FIELD'],
    ] as const) {
      for (const call of [
        http()
          .post(path)
          .send({ ...payload(), [field]: value }),
        http()
          .patch(`${path}/${saved.id}`)
          .send({ [field]: value }),
      ]) {
        const invalid = await call.set(authA).expect(400);
        expect(invalid.body.error).toMatchObject({
          code: 'VALIDATION_ERROR',
          fields: { [field]: expect.arrayContaining([code]) },
        });
      }
    }
    const required = await http().post(path).set(authA).send({}).expect(400);
    expect(required.body.error.fields).toEqual({
      providerId: ['REQUIRED'],
    });
    const requiredLegacy = await http()
      .post(path)
      .set(authA)
      .send({ providerId: providerIds[0] })
      .expect(400);
    expect(requiredLegacy.body.error.fields).toEqual({
      accountIdentifier: ['REQUIRED'],
      phone: ['REQUIRED'],
    });
    const invalidId = await http()
      .patch(`${path}/not-a-uuid`)
      .set(authA)
      .send({ phone: 'test' })
      .expect(400);
    expect(invalidId.body.error.code).toBe('BAD_REQUEST');
    expect((await list().expect(200)).body.data.items).toEqual([saved]);
  });

  it('rejects invalid or unknown pagination parameters', async () => {
    for (const [field, value] of [
      ['page', 0],
      ['page', 1_000_001],
      ['limit', 101],
      ['limit', 'abc'],
      ['limit', 1.5],
      ['sort', 'name'],
    ]) {
      const result = await list()
        .query({ [field]: value })
        .expect(400);
      expect(result.body.error.code).toBe('VALIDATION_ERROR');
      expect(result.body.error.fields[field]).toEqual(expect.any(Array));
    }
  });

  it('requires login and the customer role on every route, even for CRM staff', async () => {
    const calls = () => [
      http().get(path),
      http().post(path).send(payload()),
      http().patch(`${path}/${randomUUID()}`).send({ phone: 'test' }),
    ];
    for (const call of calls()) {
      const missing = await call.expect(401);
      expect(missing.body.error.code).toBe('UNAUTHORIZED');
    }
    for (const call of calls()) {
      const denied = await call.set(staffAuth).expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('documents the customer routes, DTOs, pagination, and envelopes in OpenAPI', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    for (const [url, method, success, errors] of [
      [path, 'get', '200', ['400', '401', '403']],
      [path, 'post', '201', ['400', '401', '403']],
      [`${path}/{id}`, 'patch', '200', ['400', '401', '403', '404']],
    ] as const) {
      const operation = body.paths[url][method];
      expect(operation.security).toContainEqual({ bearer: [] });
      expect(Object.keys(operation.responses)).toEqual(
        expect.arrayContaining([...errors]),
      );
      expect(
        operation.responses[success].content['application/json'].schema
          .required,
      ).toEqual(['request_id', 'data']);
      if (method !== 'get')
        expect(
          operation.requestBody.content['application/json'].schema.$ref,
        ).toBeTruthy();
    }
    const params = body.paths[path].get.parameters as { name: string }[];
    expect(params.map(({ name }) => name).sort()).toEqual(['limit', 'page']);
    const schemas = body.components.schemas;
    expect(schemas.UpdateRemittanceServiceDto.properties).not.toHaveProperty(
      'customerId',
    );
    expect(
      schemas.UpdateRemittanceServiceDto.properties.fullName.nullable,
    ).toBe(true);
    expect(schemas.RemittanceServiceListResponseDto.properties).toHaveProperty(
      'pagination',
    );
    expect(schemas.SavedRemittanceProviderDto.properties).toHaveProperty(
      'isActive',
    );
  });
});
