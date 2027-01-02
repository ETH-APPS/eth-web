import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { ArticleObjectStorage } from '../src/articles/article-object-storage.js';
import type { CreateArticleDto } from '../src/articles/dto/create-article.dto.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureHttp } from '../src/http/configure-http.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

describe('Glossary API', () => {
  let app: NestExpressApplication;
  let db: PrismaService;
  let ownerId: string;
  let ownerAuth: { Authorization: string };
  let editorAuth: { Authorization: string };
  let deniedAuth: { Authorization: string };
  let liveId: string;
  let secondId: string;
  let scheduledId: string;
  let input: Omit<CreateArticleDto, 'faq'>;
  const userIds: string[] = [];
  const entryIds: string[] = [];
  const key = randomUUID();
  let categoryId: string;

  beforeAll(async () => {
    if (
      !process.env.DATABASE_URL ||
      !new URL(process.env.DATABASE_URL).pathname.endsWith('_test')
    ) {
      throw new Error('API tests require a dedicated *_test database');
    }
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ArticleObjectStorage)
      .useValue({
        put: () => {
          throw new Error('Unexpected storage access');
        },
        remove: () => {
          throw new Error('Unexpected storage access');
        },
      })
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    await configureLogging(app);
    configureHttp(app);
    setupApiDocs(app);
    await app.init();
    db = app.get(PrismaService);
    const passwordHash = await hashPassword('glossary-test-password');
    for (const [index, permission] of [true, true, false].entries()) {
      const user = await db.user.create({
        data: {
          email: `glossary-${index}-${key}@example.test`,
          firstName: `Editor ${index}`,
          passwordHash,
          ...(permission
            ? {
                permissionGrants: {
                  create: { permission: 'CMS_ACCESS' as const },
                },
              }
            : {}),
          ...(index === 0
            ? {
                authorProfile: {
                  create: {
                    slug: `glossary-author-${key}`,
                    jobTitle: 'Writer',
                    bio: 'Test author',
                    linkedinUrl: '',
                  },
                },
              }
            : {}),
        },
      });
      userIds.push(user.id);
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: user.email, password: 'glossary-test-password' })
        .expect(200);
      const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };
      if (index === 0) {
        ownerId = user.id;
        ownerAuth = auth;
      } else if (index === 1) editorAuth = auth;
      else deniedAuth = auth;
    }
    const category = await db.articleCategory.create({
      data: {
        name: `Glossary ${key}`,
        normalizedName: `glossary ${key}`,
        slug: `glossary-${key}`,
      },
    });
    categoryId = category.id;
    const media = [];
    for (const kind of ['ARTICLE_COVER', 'BANNER_ILLUSTRATION'] as const) {
      media.push(
        await db.mediaAsset.create({
          data: {
            kind,
            objectKey: `glossary/${key}/${kind}`,
            publicUrl: `https://cdn.example.test/${key}/${kind}.webp`,
            sizeBytes: 128,
            mimeType: 'image/webp',
            width: 800,
            height: 400,
            uploadedById: ownerId,
          },
        }),
      );
    }
    const banner = await db.articleBanner.create({
      data: {
        title: 'Test banner',
        description: 'Test description',
        imageMediaId: media[1]!.id,
        createdById: ownerId,
      },
    });
    input = {
      title: 'Sea Freight Guide',
      slug: `glossary-live-${key}`,
      metaDescription: 'Shipping guide',
      coverMediaId: media[0]!.id,
      coverImageAlt: 'Cargo',
      bodyHtml: '<p>Live body.</p>',
      keyPoints: ['Point'],
      categoryId,
      tagIds: [],
      bannerId: banner.id,
    };
    liveId = (await createArticle(input)).id;
    secondId = (
      await createArticle({
        ...input,
        title: 'Air Freight Guide',
        slug: `glossary-second-${key}`,
      })
    ).id;
    scheduledId = (
      await createArticle(
        {
          ...input,
          title: 'Scheduled Guide',
          slug: `glossary-scheduled-${key}`,
        },
        new Date('2099-01-01'),
      )
    ).id;
  });

  async function createArticle(
    fields: Omit<CreateArticleDto, 'faq'>,
    publishedAt = new Date('2020-01-01'),
  ) {
    const { tagIds: _tagIds, ...data } = fields;
    return db.article.create({
      data: {
        ...data,
        bannerId: fields.bannerId!,
        authorId: ownerId,
        publishedAt,
        updatedAt: new Date('2020-02-01'),
      },
    });
  }

  async function createEntry(
    keyword: string,
    articleId: string | null = liveId,
  ) {
    return postEntry({ keyword, articleId });
  }

  async function postEntry(payload: {
    keyword: string;
    articleId?: string | null;
  }) {
    const result = await request(app.getHttpServer())
      .post('/cms/glossary')
      .set(editorAuth)
      .send(payload)
      .expect(201);
    const id: unknown = result.body.data.id;
    if (typeof id === 'string') entryIds.push(id);
    return result;
  }

  async function cleanEntries() {
    await db.glossaryEntry.deleteMany({
      where: {
        OR: [
          { id: { in: entryIds } },
          { article: { authorId: { in: userIds } } },
        ],
      },
    });
    entryIds.length = 0;
  }

  beforeEach(async () => {
    await cleanEntries();
    await db.article.update({
      where: { id: liveId },
      data: { title: input.title, publishedAt: new Date('2020-01-01') },
    });
  });

  afterAll(async () => {
    if (db) {
      await cleanEntries();
      await db.articleDraft.deleteMany({
        where: { authorId: { in: userIds } },
      });
      await db.article.deleteMany({ where: { authorId: { in: userIds } } });
      await db.articleBanner.deleteMany({
        where: { createdById: { in: userIds } },
      });
      await db.mediaAsset.deleteMany({
        where: { uploadedById: { in: userIds } },
      });
      if (categoryId)
        await db.articleCategory.delete({ where: { id: categoryId } });
      await db.refreshSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await db.userPermissionGrant.deleteMany({
        where: { userId: { in: userIds } },
      });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app?.close();
  });

  it('documents the flat public array, guarded CMS operations, and delete conflict', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    const document = response.body;
    const publicGet = document.paths['/glossary'].get;
    expect(publicGet.security ?? []).toEqual([]);
    expect(
      publicGet.responses['200'].content['application/json'].schema.properties
        .data,
    ).toEqual({
      type: 'array',
      items: { $ref: '#/components/schemas/GlossaryEntryResponseDto' },
    });
    for (const [path, methods] of [
      ['/cms/glossary', ['get', 'post']],
      ['/cms/glossary/{id}', ['put', 'delete']],
    ] as const) {
      for (const method of methods)
        expect(document.paths[path][method].security).toEqual([{ bearer: [] }]);
    }
    expect(document.paths['/cms/glossary'].post.responses).toHaveProperty(
      '409',
    );
    expect(
      document.paths['/cms/glossary/{id}'].delete.responses,
    ).toHaveProperty('204');
    expect(
      document.paths['/cms/articles/{id}'].delete.responses['409'].description,
    ).toBe('ARTICLE_USED_BY_GLOSSARY');
    expect(
      Object.keys(
        document.components.schemas.GlossaryEntryResponseDto.properties,
      ).sort(),
    ).toEqual(['article', 'id', 'keyword', 'letter']);
    expect(
      Object.keys(
        document.components.schemas.GlossaryArticleResponseDto.properties,
      ).sort(),
    ).toEqual(['id', 'slug', 'title']);
    const schemas = document.components.schemas;
    for (const [path, method, dto, required] of [
      ['/cms/glossary', 'post', 'CreateGlossaryEntryDto', ['keyword']],
      [
        '/cms/glossary/{id}',
        'put',
        'UpdateGlossaryEntryDto',
        ['keyword', 'articleId'],
      ],
    ] as const) {
      expect(
        document.paths[path][method].requestBody.content['application/json']
          .schema,
      ).toEqual({ $ref: `#/components/schemas/${dto}` });
      expect(schemas[dto].required).toEqual(required);
      expect(schemas[dto].properties.articleId).toMatchObject({
        type: 'string',
        format: 'uuid',
        nullable: true,
      });
    }
    expect(schemas.GlossaryEntryResponseDto.required).toContain('article');
    expect(schemas.GlossaryEntryResponseDto.properties.article.oneOf).toEqual([
      { $ref: '#/components/schemas/GlossaryArticleResponseDto' },
      { type: 'object', nullable: true, enum: [null] },
    ]);
  });

  it('returns true empty results, default pagination, and the existing envelope', async () => {
    const response = await request(app.getHttpServer())
      .get('/glossary')
      .set('x-request-id', 'glossary-empty')
      .expect(200);
    expect(response.body).toEqual({ request_id: 'glossary-empty', data: [] });
    expect(response.headers['cache-control']).toBe('no-store');
    const cms = await request(app.getHttpServer())
      .get('/cms/glossary')
      .set(editorAuth)
      .expect(200);
    expect(cms.body.data).toEqual({
      items: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
    });
    expect(cms.headers['cache-control']).toBe('no-store');
  });

  it('creates without an article using either omission or explicit null, and lists all-null rows', async () => {
    const withoutId = await postEntry({ keyword: ' Sea Freight ' });
    const withNull = await postEntry({ keyword: 'CBM', articleId: null });
    expect(withoutId.headers['cache-control']).toBe('no-store');
    expect(withoutId.body.data).toEqual({
      id: expect.any(String),
      keyword: 'Sea Freight',
      letter: 'S',
      article: null,
    });
    expect(withNull.body.data).toEqual({
      id: expect.any(String),
      keyword: 'CBM',
      letter: 'C',
      article: null,
    });
    expect(
      await db.glossaryEntry.findMany({ select: { articleId: true } }),
    ).toEqual([{ articleId: null }, { articleId: null }]);
    const items = [withNull.body.data, withoutId.body.data];
    const publicList = await request(app.getHttpServer())
      .get('/glossary')
      .expect(200);
    expect(publicList.body.data).toEqual(items);
    const cms = await request(app.getHttpServer())
      .get('/cms/glossary')
      .set(editorAuth)
      .expect(200);
    expect(cms.body.data).toEqual({
      items,
      pagination: { page: 1, limit: 12, total: 2, totalPages: 1 },
    });
  });

  it('attaches and detaches the same keyword, preserves the article, and unblocks its deletion', async () => {
    const article = await createArticle({
      ...input,
      slug: `glossary-lifecycle-${key}`,
    });
    const created = await createEntry('CBM', null);
    const path = `/cms/glossary/${created.body.data.id}`;
    const attach = await request(app.getHttpServer())
      .put(path)
      .set(editorAuth)
      .send({ keyword: 'CBM', articleId: article.id })
      .expect(200);
    expect(attach.body.data).toEqual({
      ...created.body.data,
      article: { id: article.id, slug: article.slug, title: article.title },
    });
    const blocked = await request(app.getHttpServer())
      .delete(`/cms/articles/${article.id}`)
      .set(ownerAuth)
      .expect(409);
    expect(blocked.body.error.code).toBe('ARTICLE_USED_BY_GLOSSARY');
    const detach = await request(app.getHttpServer())
      .put(path)
      .set(editorAuth)
      .send({ keyword: 'CBM', articleId: null })
      .expect(200);
    expect(detach.headers['cache-control']).toBe('no-store');
    expect(detach.body.data).toEqual(created.body.data);
    expect(
      await db.article.findUniqueOrThrow({ where: { id: article.id } }),
    ).toEqual(article);
    await request(app.getHttpServer())
      .delete(`/cms/articles/${article.id}`)
      .set(ownerAuth)
      .expect(204);
    const publicList = await request(app.getHttpServer())
      .get('/glossary')
      .expect(200);
    expect(publicList.body.data).toEqual([created.body.data]);
    await request(app.getHttpServer()).delete(path).set(editorAuth).expect(204);
    expect(await db.glossaryEntry.count()).toBe(0);
  });

  it('normalizes before length validation and allows shared management without an author profile', async () => {
    const before = await db.article.findUniqueOrThrow({
      where: { id: liveId },
    });
    const detailBefore = await request(app.getHttpServer())
      .get(`/articles/${input.slug}`)
      .expect(200);
    const cardBefore = await request(app.getHttpServer())
      .get('/articles')
      .query({ q: input.title })
      .expect(200);
    const response = await createEntry(`${' '.repeat(190)}Ｓｅａ\t Freight\n`);
    expect(response.body.data).toEqual({
      id: expect.any(String),
      keyword: 'Sea Freight',
      letter: 'S',
      article: { id: liveId, slug: input.slug, title: input.title },
    });
    const stored = await db.glossaryEntry.findUniqueOrThrow({
      where: { id: response.body.data.id },
    });
    expect(stored.normalizedKeyword).toBe('sea freight');
    await createEntry('Biaya Sea Freight');
    const shared = await request(app.getHttpServer())
      .get('/cms/glossary')
      .set(ownerAuth)
      .expect(200);
    expect(shared.body.data.pagination.total).toBe(2);
    expect(
      await db.article.findUniqueOrThrow({ where: { id: liveId } }),
    ).toEqual(before);
    const detailAfter = await request(app.getHttpServer())
      .get(`/articles/${input.slug}`)
      .expect(200);
    const cardAfter = await request(app.getHttpServer())
      .get('/articles')
      .query({ q: input.title })
      .expect(200);
    expect(detailAfter.body.data).toEqual(detailBefore.body.data);
    expect(cardAfter.body.data).toEqual(cardBefore.body.data);
  });

  it.each([
    ['Économie', 'E'],
    ['A\u030Angstrom', 'A'],
    ['1688', '#'],
    ['国际货运', '#'],
    ['🚢 Cargo', '#'],
    ['<b>CBM</b>', '#'],
    ['x'.repeat(180), 'X'],
  ])(
    'derives the same letter for %s in public, CMS and mutation responses',
    async (keyword, letter) => {
      const created = await createEntry(keyword);
      expect(created.body.data.letter).toBe(letter);
      const publicList = await request(app.getHttpServer())
        .get('/glossary')
        .expect(200);
      const cms = await request(app.getHttpServer())
        .get('/cms/glossary')
        .set(editorAuth)
        .expect(200);
      expect(publicList.body.data).toEqual([created.body.data]);
      expect(cms.body.data.items).toEqual(publicList.body.data);
    },
  );

  it.each([' sea freight ', 'SEA\n\tFREIGHT', 'Ｓｅａ　Ｆｒｅｉｇｈｔ'])(
    'rejects normalized duplicate %s with 409',
    async (keyword) => {
      await createEntry('Sea Freight');
      const conflict = await request(app.getHttpServer())
        .post('/cms/glossary')
        .set(editorAuth)
        .send({ keyword, articleId: null })
        .expect(409);
      expect(conflict.body.error.code).toBe('GLOSSARY_KEYWORD_CONFLICT');
      expect(await db.glossaryEntry.count()).toBe(1);
    },
  );

  it('arbitrates concurrent creates and updates with the database unique constraint', async () => {
    const created = await Promise.all(
      ['CBM', '  cbm  '].map((keyword) =>
        request(app.getHttpServer())
          .post('/cms/glossary')
          .set(editorAuth)
          .send({ keyword, articleId: liveId }),
      ),
    );
    expect(
      created.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
    const first = await createEntry('Air Cargo');
    const second = await createEntry('Ocean Cargo');
    const updated = await Promise.all(
      [first, second].map((result) =>
        request(app.getHttpServer())
          .put(`/cms/glossary/${result.body.data.id}`)
          .set(editorAuth)
          .send({ keyword: 'Cargo', articleId: secondId }),
      ),
    );
    expect(
      updated.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    expect(await db.glossaryEntry.count()).toBe(3);
  });

  it('updates keyword/letter and target atomically without changing either article', async () => {
    const entry = await createEntry('CBM');
    const before = await db.article.findMany({
      where: { id: { in: [liveId, secondId] } },
      orderBy: { id: 'asc' },
    });
    const updated = await request(app.getHttpServer())
      .put(`/cms/glossary/${entry.body.data.id}`)
      .set(ownerAuth)
      .send({ keyword: '  Air\t Cargo ', articleId: secondId })
      .expect(200);
    expect(updated.body.data).toMatchObject({
      id: entry.body.data.id,
      keyword: 'Air Cargo',
      letter: 'A',
      article: { id: secondId },
    });
    expect(
      await db.article.findMany({
        where: { id: { in: [liveId, secondId] } },
        orderBy: { id: 'asc' },
      }),
    ).toEqual(before);
    await createEntry('Existing keyword');
    const storedBefore = await db.glossaryEntry.findUniqueOrThrow({
      where: { id: entry.body.data.id },
    });
    await request(app.getHttpServer())
      .put(`/cms/glossary/${entry.body.data.id}`)
      .set(editorAuth)
      .send({ keyword: 'existing KEYWORD', articleId: liveId })
      .expect(409);
    expect(
      await db.glossaryEntry.findUniqueOrThrow({
        where: { id: entry.body.data.id },
      }),
    ).toEqual(storedBefore);
    await request(app.getHttpServer())
      .put(`/cms/glossary/${entry.body.data.id}`)
      .set(editorAuth)
      .send({ keyword: 'existing KEYWORD', articleId: null })
      .expect(409);
    expect(
      await db.glossaryEntry.findUniqueOrThrow({
        where: { id: entry.body.data.id },
      }),
    ).toEqual(storedBefore);
  });

  it('paginates the CMS list while returning the full sorted public list', async () => {
    const keywords = [
      'Zebra',
      'apple',
      'Banana',
      ...Array.from(
        { length: 12 },
        (_, index) => `Cargo ${String(index).padStart(2, '0')}`,
      ),
    ];
    for (const [index, keyword] of keywords.toReversed().entries())
      await createEntry(keyword, index % 2 === 0 ? null : liveId);
    const expected = [...keywords].sort((a, b) =>
      a.toLowerCase().localeCompare(b.toLowerCase()),
    );
    const publicList = await request(app.getHttpServer())
      .get('/glossary')
      .expect(200);
    expect(
      publicList.body.data.map((entry: { keyword: string }) => entry.keyword),
    ).toEqual(expected);
    const first = await request(app.getHttpServer())
      .get('/cms/glossary')
      .set(editorAuth)
      .expect(200);
    expect(
      first.body.data.items.map((entry: { keyword: string }) => entry.keyword),
    ).toEqual(expected.slice(0, 12));
    expect(first.body.data.pagination).toEqual({
      page: 1,
      limit: 12,
      total: 15,
      totalPages: 2,
    });
    const second = await request(app.getHttpServer())
      .get('/cms/glossary?page=2')
      .set(editorAuth)
      .expect(200);
    expect(
      second.body.data.items.map((entry: { keyword: string }) => entry.keyword),
    ).toEqual(expected.slice(12));
    const beyond = await request(app.getHttpServer())
      .get('/cms/glossary?page=1000000&limit=100')
      .set(editorAuth)
      .expect(200);
    expect(beyond.body.data).toEqual({
      items: [],
      pagination: { page: 1000000, limit: 100, total: 15, totalPages: 1 },
    });
  });

  it('searches keyword or current article title, case-insensitively, with literal wildcards', async () => {
    await createEntry('Biaya Sea Freight');
    await createEntry('CBM', secondId);
    for (const q of [' sea FREIGHT ', 'biaya', 'AIR freight']) {
      const result = await request(app.getHttpServer())
        .get('/cms/glossary')
        .set(editorAuth)
        .query({ q, limit: 1 })
        .expect(200);
      expect(result.body.data.items).toHaveLength(1);
      expect(result.body.data.items[0].keyword).toBe(
        q.includes('AIR') ? 'CBM' : 'Biaya Sea Freight',
      );
      expect(result.body.data.pagination.total).toBe(1);
    }
    for (const q of ['%', '_', '\\', 'no matching entry']) {
      const result = await request(app.getHttpServer())
        .get('/cms/glossary')
        .set(editorAuth)
        .query({ q })
        .expect(200);
      expect(result.body.data.pagination.total).toBe(0);
      expect(result.body.data.items).toEqual([]);
    }
    for (const keyword of ['100% Cargo', 'under_score', 'back\\slash'])
      await createEntry(keyword);
    for (const q of ['%', '_', '\\']) {
      const result = await request(app.getHttpServer())
        .get('/cms/glossary')
        .set(editorAuth)
        .query({ q })
        .expect(200);
      expect(result.body.data.pagination.total).toBe(1);
    }
  });

  it('counts and paginates keyword and title matches together in a mixed list', async () => {
    const byKeyword = await createEntry('Air cargo', null);
    const byTitle = await createEntry('CBM', secondId);
    await createEntry('Ocean Cargo', null);
    for (const [index, entry] of [byKeyword, byTitle].entries()) {
      const page = index + 1;
      const result = await request(app.getHttpServer())
        .get('/cms/glossary')
        .query({ q: 'aIR', page, limit: 1 })
        .set(editorAuth)
        .expect(200);
      expect(result.body.data).toEqual({
        items: [entry.body.data],
        pagination: { page, limit: 1, total: 2, totalPages: 2 },
      });
    }
  });

  it.each([
    { keyword: '', field: 'keyword' },
    { keyword: '\t \n', field: 'keyword' },
    { keyword: null, field: 'keyword' },
    { keyword: 123, field: 'keyword' },
    { keyword: ['CBM'], field: 'keyword' },
    { keyword: 'x'.repeat(181), field: 'keyword' },
    { keyword: 'CBM', articleId: 'invalid', field: 'articleId' },
    { articleId: null, field: 'keyword' },
    { keyword: 'CBM', letter: 'C', field: 'letter' },
  ])(
    'rejects invalid payload $field without partial writes',
    async ({ field, ...changes }) => {
      const result = await request(app.getHttpServer())
        .post('/cms/glossary')
        .set(editorAuth)
        .send({ articleId: liveId, ...changes })
        .expect(400);
      expect(result.body.error.code).toBe('VALIDATION_ERROR');
      expect(result.body.error.fields[field].length).toBeGreaterThan(0);
      expect(await db.glossaryEntry.count()).toBe(0);
    },
  );

  it('requires both replacement fields and rejects missing/scheduled/draft targets without changing the entry', async () => {
    const entry = await createEntry('CBM');
    const storedBefore = await db.glossaryEntry.findUniqueOrThrow({
      where: { id: entry.body.data.id },
    });
    const draft = await db.articleDraft.create({
      data: { authorId: ownerId, payload: { title: 'Draft only' } },
    });
    for (const [articleId, code] of [
      ['', 'REQUIRED'],
      ['not-a-uuid', 'INVALID_VALUE'],
      [123, 'INVALID_VALUE'],
      [randomUUID(), 'INVALID_REFERENCE'],
      [draft.id, 'INVALID_REFERENCE'],
      [scheduledId, 'ARTICLE_NOT_PUBLISHED'],
    ]) {
      for (const method of ['post', 'put'] as const) {
        const path =
          method === 'post'
            ? '/cms/glossary'
            : `/cms/glossary/${entry.body.data.id}`;
        const result = await request(app.getHttpServer())
          [method](path)
          .set(editorAuth)
          .send({ keyword: 'New keyword', articleId })
          .expect(400);
        expect(result.body.error.fields.articleId).toEqual([code]);
      }
    }
    for (const payload of [{ keyword: 'Replacement' }, { articleId: null }]) {
      const result = await request(app.getHttpServer())
        .put(`/cms/glossary/${entry.body.data.id}`)
        .set(editorAuth)
        .send(payload)
        .expect(400);
      expect(result.body.error.fields).toEqual(
        'keyword' in payload
          ? { articleId: ['REQUIRED'] }
          : { keyword: ['REQUIRED'] },
      );
    }
    expect(
      await db.glossaryEntry.findUniqueOrThrow({
        where: { id: entry.body.data.id },
      }),
    ).toEqual(storedBefore);
    expect(await db.glossaryEntry.count()).toBe(1);
  });

  it('filters nonpublic targets on the server while the CMS retains stored entries', async () => {
    const entry = await createEntry('Sea Freight');
    const unlinked = await createEntry('CBM', null);
    await db.article.update({
      where: { id: liveId },
      data: { publishedAt: new Date('2099-01-01') },
    });
    const hidden = await request(app.getHttpServer())
      .get('/glossary')
      .expect(200);
    expect(hidden.body.data).toEqual([unlinked.body.data]);
    const cms = await request(app.getHttpServer())
      .get('/cms/glossary')
      .set(editorAuth)
      .expect(200);
    expect(cms.body.data.items).toEqual([unlinked.body.data, entry.body.data]);
    await db.article.update({
      where: { id: liveId },
      data: { publishedAt: new Date(Date.now() - 1) },
    });
    const visible = await request(app.getHttpServer())
      .get('/glossary')
      .expect(200);
    expect(visible.body.data).toEqual([unlinked.body.data, entry.body.data]);
  });

  it('keeps the keyword and URL stable through draft edits and published title changes', async () => {
    const entry = await createEntry('Sea Freight');
    const draft = await request(app.getHttpServer())
      .post(`/cms/articles/${liveId}/draft`)
      .set(ownerAuth)
      .expect(200);
    await request(app.getHttpServer())
      .put(`/cms/article-drafts/${draft.body.data.id}`)
      .set(ownerAuth)
      .send({ title: 'Draft revision title', version: draft.body.data.version })
      .expect(200);
    const beforePublish = await request(app.getHttpServer())
      .get('/glossary')
      .expect(200);
    expect(beforePublish.body.data).toEqual([entry.body.data]);
    await request(app.getHttpServer())
      .put(`/cms/articles/${liveId}`)
      .set(ownerAuth)
      .send({ ...input, title: 'Updated published guide' })
      .expect(200);
    const after = await request(app.getHttpServer())
      .get('/glossary')
      .expect(200);
    expect(after.body.data).toEqual([
      {
        ...entry.body.data,
        article: {
          id: liveId,
          slug: input.slug,
          title: 'Updated published guide',
        },
      },
    ]);
    const cms = await request(app.getHttpServer())
      .get('/cms/glossary?q=updated%20published')
      .set(editorAuth)
      .expect(200);
    expect(cms.body.data.items).toEqual(after.body.data);
  });

  it('protects referenced articles with a restrictive FK and allows deletion after the last reference moves', async () => {
    const disposable = await createArticle({
      ...input,
      slug: `delete-${randomUUID()}`,
    });
    const first = await createEntry('CBM', disposable.id);
    const second = await createEntry('Volume', disposable.id);
    await expect(
      db.article.delete({ where: { id: disposable.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await request(app.getHttpServer())
      .delete(`/cms/articles/${disposable.id}`)
      .set(editorAuth)
      .expect(409);
    const conflict = await request(app.getHttpServer())
      .delete(`/cms/articles/${disposable.id}`)
      .set(ownerAuth)
      .expect(409);
    expect(conflict.body.error.code).toBe('ARTICLE_USED_BY_GLOSSARY');
    const deleted = await request(app.getHttpServer())
      .delete(`/cms/glossary/${first.body.data.id}`)
      .set(ownerAuth)
      .expect(204);
    expect(deleted.text).toBe('');
    await request(app.getHttpServer())
      .delete(`/cms/articles/${disposable.id}`)
      .set(ownerAuth)
      .expect(409);
    await request(app.getHttpServer())
      .put(`/cms/glossary/${second.body.data.id}`)
      .set(editorAuth)
      .send({ keyword: 'Volume', articleId: liveId })
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/cms/articles/${disposable.id}`)
      .set(editorAuth)
      .expect(204);
    expect(
      await db.article.findUnique({ where: { id: liveId } }),
    ).not.toBeNull();
    await request(app.getHttpServer())
      .delete(`/cms/glossary/${second.body.data.id}`)
      .set(editorAuth)
      .expect(204);
    await request(app.getHttpServer())
      .delete(`/cms/glossary/${second.body.data.id}`)
      .set(editorAuth)
      .expect(404);
  });

  it('handles concurrent article deletion and glossary creation without orphans or database 500s', async () => {
    for (let index = 0; index < 3; index++) {
      const article = await createArticle({
        ...input,
        slug: `race-${randomUUID()}`,
      });
      const [created, deleted] = await Promise.all([
        request(app.getHttpServer())
          .post('/cms/glossary')
          .set(editorAuth)
          .send({ keyword: `Race ${index}`, articleId: article.id }),
        request(app.getHttpServer())
          .delete(`/cms/articles/${article.id}`)
          .set(ownerAuth),
      ]);
      if (created.status === 201) {
        expect(deleted.status).toBe(409);
        expect(deleted.body.error.code).toBe('ARTICLE_USED_BY_GLOSSARY');
        expect(
          await db.article.findUnique({ where: { id: article.id } }),
        ).not.toBeNull();
      } else {
        expect(created.status).toBe(400);
        expect(created.body.error.fields.articleId).toEqual([
          'INVALID_REFERENCE',
        ]);
        expect(deleted.status).toBe(204);
        expect(
          await db.glossaryEntry.count({ where: { articleId: article.id } }),
        ).toBe(0);
      }
    }
  });

  it.each(['attach', 'detach'] as const)(
    'handles concurrent article deletion and %s without losing the keyword',
    async (operation) => {
      for (let index = 0; index < 3; index++) {
        const article = await createArticle({
          ...input,
          slug: `race-${randomUUID()}`,
        });
        const keyword = `Race ${index}`;
        const initial = operation === 'attach' ? null : article.id;
        const entry = await createEntry(keyword, initial);
        const id: unknown = entry.body.data.id;
        if (typeof id !== 'string')
          throw new Error('Missing glossary entry ID');
        const [saved, deleted] = await Promise.all([
          request(app.getHttpServer())
            .put(`/cms/glossary/${id}`)
            .set(editorAuth)
            .send({
              keyword,
              articleId: operation === 'attach' ? article.id : null,
            }),
          request(app.getHttpServer())
            .delete(`/cms/articles/${article.id}`)
            .set(ownerAuth),
        ]);
        const stored = await db.glossaryEntry.findUniqueOrThrow({
          where: { id },
        });
        expect(stored.keyword).toBe(keyword);
        if (operation === 'attach') {
          if (saved.status === 200) {
            expect(stored.articleId).toBe(article.id);
            expect(deleted.status).toBe(409);
          } else {
            expect(saved.status).toBe(400);
            expect(saved.body.error.fields.articleId).toEqual([
              'INVALID_REFERENCE',
            ]);
            expect(stored.articleId).toBeNull();
            expect(deleted.status).toBe(204);
          }
        } else {
          expect(saved.status).toBe(200);
          expect(saved.body.data.article).toBeNull();
          expect(stored.articleId).toBeNull();
          expect([204, 409]).toContain(deleted.status);
        }
        if (deleted.status === 409) {
          expect(deleted.body.error.code).toBe('ARTICLE_USED_BY_GLOSSARY');
          expect(
            await db.article.findUnique({ where: { id: article.id } }),
          ).not.toBeNull();
          if (operation === 'detach') {
            await request(app.getHttpServer())
              .delete(`/cms/articles/${article.id}`)
              .set(ownerAuth)
              .expect(204);
          }
        } else {
          expect(
            await db.article.findUnique({ where: { id: article.id } }),
          ).toBeNull();
        }
      }
    },
  );

  it.each(['get', 'post', 'put', 'delete'] as const)(
    'enforces CMS authentication and permission on %s',
    async (method) => {
      const path = ['put', 'delete'].includes(method)
        ? `/cms/glossary/${randomUUID()}`
        : '/cms/glossary';
      for (const auth of [undefined, deniedAuth]) {
        const call = request(app.getHttpServer())[method](path);
        if (auth) call.set(auth);
        if (method === 'post' || method === 'put')
          call.send({ keyword: 'CBM', articleId: null });
        await call.expect(auth ? 403 : 401);
      }
    },
  );

  it('returns 404 for absent entries and 400 for invalid UUID paths', async () => {
    for (const method of ['put', 'delete'] as const) {
      for (const id of [randomUUID(), 'invalid']) {
        const call = request(app.getHttpServer())
          [method](`/cms/glossary/${id}`)
          .set(editorAuth);
        if (method === 'put') call.send({ keyword: 'CBM', articleId: liveId });
        await call.expect(id === 'invalid' ? 400 : 404);
      }
    }
  });

  it.each([
    { page: 0 },
    { page: 1000001 },
    { page: 1.5 },
    { limit: 0 },
    { limit: 101 },
    { limit: 'no' },
    { q: 'x'.repeat(201) },
    { letter: 'B' },
  ])('rejects invalid CMS query %j', async (query) => {
    const result = await request(app.getHttpServer())
      .get('/cms/glossary')
      .set(editorAuth)
      .query(query)
      .expect(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects public query parameters rather than silently truncating or filtering the list', async () => {
    const result = await request(app.getHttpServer())
      .get('/glossary?limit=1')
      .expect(400);
    expect(result.body.error.fields.limit).toEqual(['UNKNOWN_FIELD']);
  });

  it('preserves unexpected database failures as errors instead of an empty success', async () => {
    const failure = vi
      .spyOn(db.glossaryEntry, 'findMany')
      .mockRejectedValueOnce(new Error('Sensitive database failure'));
    try {
      const result = await request(app.getHttpServer())
        .get('/glossary')
        .expect(500);
      expect(result.body).not.toHaveProperty('data');
      expect(JSON.stringify(result.body)).not.toContain(
        'Sensitive database failure',
      );
    } finally {
      failure.mockRestore();
    }
  });
});
