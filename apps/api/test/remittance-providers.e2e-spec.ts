import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import sharp from 'sharp';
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
  const input = {
    code: `a-${key}`,
    name: 'Test provider',
    category: 'BANK',
    supportedRecipientMethods: ['PHONE'],
  };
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
          logoUrl: null,
          supportedRecipientMethods:
            code === 'alipay'
              ? ['QR', 'PHONE']
              : code === 'wechat-pay'
                ? ['QR']
                : code === 'bank-of-china'
                  ? ['BANK_ACCOUNT']
                  : [],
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

  it('documents the actual CRM provider creation errors', async () => {
    const docs = (await http().get('/docs-json').expect(200)).body;
    const { responses } = docs.paths[crmPath].post;
    const { supportedRecipientMethods: _, ...withoutMethods } = input;
    await http().post(crmPath).set(crmAuth).send(input).expect(201);
    const cases = [
      [
        400,
        'validation',
        http().post(crmPath).set(crmAuth).send(withoutMethods),
        {
          code: 'VALIDATION_ERROR',
          message: 'Payload Validation Failed',
          fields: { supportedRecipientMethods: ['REQUIRED'] },
        },
      ],
      [
        401,
        'missingToken',
        http().post(crmPath).send(input),
        { code: 'UNAUTHORIZED', message: 'Authentication required' },
      ],
      [
        401,
        'invalidToken',
        http().post(crmPath).auth('invalid', { type: 'bearer' }).send(input),
        { code: 'UNAUTHORIZED', message: 'Invalid access token' },
      ],
      [
        403,
        'insufficientAccess',
        http().post(crmPath).set(staffAuth).send(input),
        { code: 'FORBIDDEN', message: 'Insufficient access' },
      ],
      [
        409,
        'duplicateCode',
        http().post(crmPath).set(crmAuth).send(input),
        {
          code: 'CONFLICT',
          message: 'Remittance provider code is already in use',
        },
      ],
    ] as const;
    for (const [status, name, call, expected] of cases) {
      const { body, headers } = await call.expect(status);
      expect(body).toEqual({
        request_id: headers['x-request-id'],
        error: expected,
      });
      expect(
        responses[status].content['application/json'].examples[name].value
          .error,
      ).toEqual(body.error);
    }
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
    const post =
      body.paths[crmPath].post.requestBody.content['application/json'];
    expect(
      Object.values(post.examples).map(
        (example) => (example as { value: object }).value,
      ),
    ).toMatchObject([
      {
        code: 'alipay',
        name: 'Alipay',
        category: 'E_WALLET',
        supportedRecipientMethods: ['QR', 'PHONE'],
      },
      {
        code: 'wechat-pay',
        name: 'WePay',
        category: 'E_WALLET',
        supportedRecipientMethods: ['QR'],
      },
      {
        code: 'bank-of-china',
        name: 'Bank of China',
        category: 'BANK',
        supportedRecipientMethods: ['BANK_ACCOUNT'],
      },
    ]);
    expect(
      body.components.schemas.CreateRemittanceProviderDto.required,
    ).toContain('supportedRecipientMethods');
    expect(
      body.components.schemas.UpdateRemittanceProviderDto.required ?? [],
    ).toEqual([]);
    expect(
      body.components.schemas.RemittanceProviderResponseDto.properties.logoUrl
        .nullable,
    ).toBe(true);
    expect(
      body.components.schemas.RemittanceProviderResponseDto.properties,
    ).not.toHaveProperty('logoStorageKey');
    const upload = body.paths[`${crmPath}/{id}/logo`].post;
    expect(upload.security).toContainEqual({ bearer: [] });
    expect(
      upload.requestBody.content['multipart/form-data'].schema.properties.logo,
    ).toEqual({ type: 'string', format: 'binary' });
  });

  it('persists and replaces method lists independently of code and category', async () => {
    const post = (supportedRecipientMethods: unknown) =>
      http()
        .post(crmPath)
        .set(crmAuth)
        .send({ ...input, supportedRecipientMethods });
    for (const invalid of [undefined, null, [], 'PHONE', ['SMS'], ['QR', 'QR']])
      await post(invalid).expect(400);
    const { body } = await post(['PHONE', 'QR']).expect(201);
    const id = body.data.id as string;
    const patch = (value: object) =>
      http().patch(`${crmPath}/${id}`).set(crmAuth).send(value);
    expect(body.data).toMatchObject({
      supportedRecipientMethods: ['PHONE', 'QR'],
      logoUrl: null,
    });
    for (const invalid of [null, [], 'PHONE', ['SMS'], ['QR', 'QR']])
      await patch({ supportedRecipientMethods: invalid }).expect(400);
    await patch({ category: 'PLATFORM' })
      .expect(200)
      .expect(({ body }) =>
        expect(body.data.supportedRecipientMethods).toEqual(['PHONE', 'QR']),
      );
    await patch({ supportedRecipientMethods: ['BANK_ACCOUNT'] }).expect(200);
    expect(
      await db.remittanceProvider.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ supportedRecipientMethods: ['BANK_ACCOUNT'] });
    for (const [path, auth] of [
      [customerPath, customerAuth],
      [crmPath, crmAuth],
    ] as const) {
      const { body } = await http().get(path).set(auth).expect(200);
      expect(body.data).toContainEqual(
        expect.objectContaining({
          id,
          supportedRecipientMethods: ['BANK_ACCOUNT'],
          logoUrl: null,
        }),
      );
    }
    const legacy = await db.remittanceProvider.findUniqueOrThrow({
      where: { code: '1688' },
    });
    await http()
      .patch(`${crmPath}/${legacy.id}`)
      .set(crmAuth)
      .send({ supportedRecipientMethods: [] })
      .expect(200)
      .expect(({ body }) =>
        expect(body.data.supportedRecipientMethods).toEqual([]),
      );
  });

  it('uploads and replaces only still provider logos with public immutable keys', async () => {
    const fixture = await logoFixture();
    const { id, upload, png, webp, objects, send } = fixture;
    try {
      await upload(png, 'logo.png', {}).expect(401);
      await upload(png, 'logo.png', customerAuth).expect(403);
      await upload(png, 'logo.png', staffAuth).expect(403);
      await http()
        .post(`${crmPath}/${randomUUID()}/logo`)
        .set(crmAuth)
        .attach('logo', png, 'logo.png')
        .expect(404);
      await http().post(`${crmPath}/${id}/logo`).set(crmAuth).expect(400);
      await upload(Buffer.from('not a png')).expect(400);
      await upload(await sharp(png).jpeg().toBuffer(), 'logo.jpg').expect(400);
      await upload(webp, 'logo.png').expect(400);
      const animationChunk = Buffer.alloc(20);
      animationChunk.writeUInt32BE(8);
      animationChunk.write('acTL', 4);
      animationChunk.writeUInt32BE(2, 8);
      await upload(
        Buffer.concat([png.subarray(0, 33), animationChunk, png.subarray(33)]),
      ).expect(400);
      await upload(Buffer.alloc(5 * 1024 * 1024 + 2)).expect(413);
      expect(send).not.toHaveBeenCalled();
      const first = (await upload(png).expect(201)).body.data;
      const second = (await upload(webp, 'logo.webp').expect(201)).body.data;
      expect(first).not.toHaveProperty('logoStorageKey');
      expect(second).not.toHaveProperty('logoStorageKey');
      expect(second.logoUrl).not.toBe(first.logoUrl);
      const { logoStorageKey } = await db.remittanceProvider.findUniqueOrThrow({
        where: { id },
      });
      expect(logoStorageKey).toMatch(
        new RegExp(`^remittance-provider-logos/test/${id}/.*\\.webp$`),
      );
      expect([...objects]).toEqual([[logoStorageKey, webp]]);
      for (const [path, auth] of [
        [customerPath, customerAuth],
        [crmPath, crmAuth],
      ] as const) {
        const { body } = await http().get(path).set(auth).expect(200);
        expect(body.data).toContainEqual(second);
      }
    } finally {
      send.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  async function logoFixture() {
    vi.stubEnv('SPACES_REGION', 'sgp1');
    vi.stubEnv('SPACES_ENDPOINT', 'https://spaces.example.test');
    vi.stubEnv('SPACES_BUCKET', 'synthetic');
    vi.stubEnv('SPACES_ACCESS_KEY_ID', 'synthetic');
    vi.stubEnv('SPACES_SECRET_ACCESS_KEY', 'synthetic');
    vi.stubEnv('SPACES_CDN_BASE_URL', 'https://cdn.example.test');
    vi.stubEnv(
      'SPACES_REMITTANCE_LOGO_PREFIX',
      'remittance-provider-logos/test',
    );
    const objects = new Map<string, Buffer>();
    const send = vi
      .spyOn(S3Client.prototype, 'send')
      .mockImplementation(async (command: unknown) => {
        if (command instanceof PutObjectCommand) {
          const { Key, Body, ACL, CacheControl } = command.input;
          expect(ACL).toBe('public-read');
          expect(CacheControl).toBe('public, max-age=31536000, immutable');
          if (!Key || !Buffer.isBuffer(Body))
            throw new Error('Invalid fixture upload');
          objects.set(Key, Body);
        } else if (
          command instanceof DeleteObjectCommand &&
          command.input.Key
        ) {
          expect(command.input.Key).toMatch(
            /^remittance-provider-logos\/test\//,
          );
          objects.delete(command.input.Key);
        } else throw new Error('Unexpected S3 command');
        return {};
      });
    const image = sharp({
      create: { width: 3, height: 3, channels: 3, background: 'red' },
    });
    const png = await image.clone().png().toBuffer();
    const webp = await image.webp().toBuffer();
    const id = (await http().post(crmPath).set(crmAuth).send(input).expect(201))
      .body.data.id as string;
    const upload = (
      bytes: Buffer,
      filename = 'logo.png',
      auth: Record<string, string> = crmAuth,
    ) =>
      http()
        .post(`${crmPath}/${id}/logo`)
        .set(auth)
        .attach('logo', bytes, filename);
    return { id, upload, png, webp, objects, send };
  }

  it('cleans failed uploads and rolled-back writes, serializes replacements and preserves uncertain COMMITs', async () => {
    const { id, upload, png, objects, send } = await logoFixture();
    const currentKey = async () =>
      (await db.remittanceProvider.findUniqueOrThrow({ where: { id } }))
        .logoStorageKey!;
    try {
      await upload(png).expect(201);
      const original = await currentKey();
      send.mockImplementationOnce(async (command: unknown) => {
        if (command instanceof PutObjectCommand && command.input.Key)
          objects.set(command.input.Key, png);
        throw new Error('Synthetic PUT response lost');
      });
      await upload(png).expect(500);
      expect([...objects.keys()]).toEqual([original]);
      await db.$executeRawUnsafe(
        'ALTER TABLE "RemittanceProvider" ADD CONSTRAINT "reject_fixture_logo" CHECK (false) NOT VALID',
      );
      try {
        await upload(png).expect(500);
        expect(await currentKey()).toBe(original);
        expect([...objects.keys()]).toEqual([original]);
      } finally {
        await db.$executeRawUnsafe(
          'ALTER TABLE "RemittanceProvider" DROP CONSTRAINT "reject_fixture_logo"',
        );
      }
      await Promise.all([upload(png).expect(201), upload(png).expect(201)]);
      const beforeUncertain = await currentKey();
      expect([...objects.keys()]).toEqual([beforeUncertain]);
      const realTransaction = db.$transaction.bind(db);
      const transaction = vi
        .spyOn(db, '$transaction')
        .mockImplementationOnce(
          async (...args: Parameters<typeof db.$transaction>) => {
            await realTransaction(...args);
            throw new Error('Synthetic COMMIT acknowledgement lost');
          },
        );
      try {
        await upload(png).expect(500);
      } finally {
        transaction.mockRestore();
      }
      const afterUncertain = await currentKey();
      expect(afterUncertain).not.toBe(beforeUncertain);
      expect([...objects.keys()]).toEqual([beforeUncertain, afterUncertain]);
    } finally {
      send.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
