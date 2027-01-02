import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { hashPassword } from '../src/auth/password.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

describe('CMS dashboard API', () => {
  let app: NestExpressApplication;
  let db: PrismaService;
  let auth: { Authorization: string };
  let otherAuth: { Authorization: string };
  let denied: { Authorization: string };
  const users: string[] = [];
  const categories: string[] = [];
  const tags: string[] = [];
  const articleIds: string[] = [];
  let draftId: string;
  let bannerId: string;
  let baseline: { banners: number; categories: number; tags: number };
  const path = '/cms/dashboard';
  const timestamp = new Date();

  beforeAll(async () => {
    if (
      !process.env.DATABASE_URL ||
      !new URL(process.env.DATABASE_URL).pathname.endsWith('_test')
    )
      throw new Error('API tests require a dedicated *_test database');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    await configureLogging(app);
    setupApiDocs(app);
    await app.init();
    db = app.get(PrismaService);
    const password = 'dashboard-synthetic-password';
    const passwordHash = await hashPassword(password);
    for (const allowed of [true, true, false]) {
      const id = randomUUID();
      const user = await db.user.create({
        data: {
          id,
          email: `dashboard-${id}@example.test`,
          firstName: 'SEO',
          lastName: id,
          passwordHash,
          ...(allowed
            ? { permissionGrants: { create: { permission: 'CMS_ACCESS' } } }
            : {}),
          authorProfile: {
            create: {
              slug: `seo-${id}`,
              jobTitle: 'Editor',
              bio: 'Fixture',
              linkedinUrl: '',
            },
          },
        },
      });
      users.push(user.id);
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      const token = { Authorization: `Bearer ${login.body.data.accessToken}` };
      if (users.length === 1) auth = token;
      else if (users.length === 2) otherAuth = token;
      else denied = token;
    }
    const empty = await request(app.getHttpServer())
      .get(path)
      .set(auth)
      .expect(200);
    expect(empty.body.data.recentArticles).toEqual({
      items: [],
      pagination: { page: 1, limit: 5, total: 0, totalPages: 0 },
    });
    baseline = empty.body.data.totals;
    for (let index = 0; index < 3; index++) {
      const key = randomUUID();
      const category = await db.articleCategory.create({
        data: {
          name: `Dashboard ${index} ${key}`,
          normalizedName: `dashboard ${index} ${key}`,
          slug: `dashboard-${key}`,
        },
      });
      categories.push(category.id);
      const tag = await db.articleTag.create({
        data: {
          name: `Dashboard tag ${index} ${key}`,
          normalizedName: `dashboard tag ${index} ${key}`,
          slug: `tag-${key}`,
        },
      });
      tags.push(tag.id);
    }
    const cover = await db.mediaAsset.create({
      data: {
        kind: 'ARTICLE_COVER',
        objectKey: `dashboard/${randomUUID()}`,
        publicUrl: 'https://cdn.example.test/cover.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        width: 32,
        height: 24,
        uploadedById: users[0]!,
      },
    });
    const image = await db.mediaAsset.create({
      data: {
        kind: 'BANNER_ILLUSTRATION',
        objectKey: `dashboard/${randomUUID()}`,
        publicUrl: 'https://cdn.example.test/banner.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        width: 32,
        height: 24,
        uploadedById: users[0]!,
      },
    });
    const banner = await db.articleBanner.create({
      data: {
        title: 'Dashboard banner',
        description: 'Fixture',
        imageMediaId: image.id,
        createdById: users[0]!,
        createdAt: new Date(timestamp.getTime() - 10000),
        updatedAt: new Date(timestamp.getTime() - 1000),
      },
    });
    bannerId = banner.id;
    for (let index = 0; index < 2; index++) {
      const article = await db.article.create({
        data: {
          slug: `dashboard-${randomUUID()}`,
          title: `Article ${index}`,
          metaDescription: 'Summary',
          bodyHtml: '<p>Private body must not be in dashboard cards</p>',
          keyPoints: [],
          coverMediaId: cover.id,
          coverImageAlt: 'Fixture',
          authorId: users[index]!,
          categoryId: categories[0]!,
          bannerId,
          publishedAt: new Date(
            timestamp.getTime() + (index ? 86400000 : -86400000),
          ),
          createdAt: new Date(timestamp.getTime() - 20000),
          updatedAt: timestamp,
        },
      });
      articleIds.push(article.id);
    }
    const draft = await db.articleDraft.create({
      data: {
        authorId: users[1]!,
        title: null,
        payload: {
          categoryId: categories[1],
          coverMediaId: 'malformed',
          slug: '',
          metaDescription: 'Incomplete draft',
          bodyHtml: '<script>raw editor input</script>',
        },
        updatedAt: timestamp,
      },
    });
    draftId = draft.id;
    await db.articleDraft.create({
      data: {
        authorId: users[0]!,
        articleId: articleIds[0]!,
        baseArticleRevision: 1,
        title: 'Revision',
        payload: {},
        updatedAt: timestamp,
      },
    });
  });

  afterAll(async () => {
    if (db) {
      await db.articleDraft.deleteMany({ where: { authorId: { in: users } } });
      await db.article.deleteMany({ where: { authorId: { in: users } } });
      await db.articleBanner.deleteMany({
        where: { createdById: { in: users } },
      });
      await db.mediaAsset.deleteMany({
        where: { uploadedById: { in: users } },
      });
      await db.articleCategory.deleteMany({
        where: { id: { in: categories } },
      });
      await db.articleTag.deleteMany({ where: { id: { in: tags } } });
      await db.refreshSession.deleteMany({ where: { userId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });

  it.each(['', '/articles', '/changes'])(
    'requires CMS permission for dashboard%s',
    async (suffix) => {
      await request(app.getHttpServer())
        .get(path + suffix)
        .expect(401);
      await request(app.getHttpServer())
        .get(path + suffix)
        .set(denied)
        .expect(403);
    },
  );

  it('returns a global consistent summary without counting revision copies as new articles', async () => {
    const response = await request(app.getHttpServer())
      .get(path)
      .set(auth)
      .expect('Cache-Control', 'no-store')
      .expect(200);
    const data = response.body.data;
    expect(data).toMatchObject({
      scope: 'ALL_AUTHORS',
      totals: {
        articles: 3,
        banners: baseline.banners + 1,
        categories: baseline.categories + 3,
        tags: baseline.tags + 3,
      },
      articleStatuses: {
        published: 1,
        scheduled: 1,
        drafts: 1,
        revisionDrafts: 1,
      },
      recentArticles: { pagination: { total: 3, totalPages: 1 } },
      recentChanges: { mode: 'LATEST_STATE' },
    });
    expect(Number.isNaN(Date.parse(data.asOf))).toBe(false);
    expect(data).not.toHaveProperty('trends');
    expect(
      data.recentArticles.items.map((item: { id: string }) => item.id).sort(),
    ).toEqual([...articleIds, draftId].sort());
    const draft = data.recentArticles.items.find(
      (item: { id: string }) => item.id === draftId,
    );
    expect(draft).toMatchObject({
      title: null,
      cover: null,
      kind: 'DRAFT',
      status: 'DRAFT',
      author: { id: users[1] },
      canEdit: true,
      canDelete: true,
      publicPath: null,
    });
    const published = data.recentArticles.items.find(
      (item: { id: string }) => item.id === articleIds[0],
    );
    expect(published).toMatchObject({
      hasRevisionDraft: true,
      status: 'PUBLISHED',
      author: { id: users[0] },
    });
    expect(published.publicPath).toMatch(/^\/artikel\/dashboard-/);
    expect(
      data.recentArticles.items.find(
        (item: { id: string }) => item.id === articleIds[1],
      ).publicPath,
    ).toBeNull();
    for (const item of data.recentArticles.items) {
      expect(item).not.toHaveProperty('bodyHtml');
      expect(item).not.toHaveProperty('payload');
      expect(item.author).not.toHaveProperty('email');
    }
    expect(
      data.categories.items.find(
        (item: { id: string }) => item.id === categories[0],
      ).articleCount,
    ).toBe(2);
    expect(
      data.categories.items.find(
        (item: { id: string }) => item.id === categories[1],
      ).articleCount,
    ).toBe(1);
    expect(
      data.categories.items.find(
        (item: { id: string }) => item.id === categories[2],
      ).articleCount,
    ).toBe(0);
    const colleague = await request(app.getHttpServer())
      .get(path)
      .set(otherAuth)
      .expect(200);
    expect(colleague.body.data.totals).toEqual(data.totals);
    expect(colleague.body.data.recentArticles).toEqual(data.recentArticles);
    await request(app.getHttpServer())
      .get(
        `/articles/${data.recentArticles.items.find((item: { status: string }) => item.status === 'SCHEDULED').slug}`,
      )
      .expect(404);
  });

  it('bounds previews and supports stable numbered pages and empty out-of-range pages', async () => {
    const response = await request(app.getHttpServer())
      .get(path)
      .set(auth)
      .query({
        recentArticlesLimit: 1,
        categoriesLimit: 1,
        tagsLimit: 1,
        changesLimit: 1,
      })
      .expect(200);
    expect(response.body.data.recentArticles.items).toHaveLength(1);
    expect(response.body.data.categories.items).toHaveLength(1);
    expect(response.body.data.tags.remaining).toBe(
      response.body.data.totals.tags - 1,
    );
    expect(response.body.data.recentChanges.items).toHaveLength(1);
    const ids = [];
    for (const page of [1, 2, 3]) {
      const result = await request(app.getHttpServer())
        .get(path + '/articles')
        .set(auth)
        .query({ page, limit: 1 })
        .expect('Cache-Control', 'no-store')
        .expect(200);
      ids.push(result.body.data.items[0].id);
    }
    expect(ids).toEqual(
      [...articleIds, draftId].sort((a, b) => b.localeCompare(a)),
    );
    for (const suffix of ['/articles', '/changes']) {
      const beyond = await request(app.getHttpServer())
        .get(path + suffix)
        .set(auth)
        .query({ page: 1000000, limit: 1 })
        .expect(200);
      expect(beyond.body.data.items).toEqual([]);
      expect(beyond.body.data.pagination.page).toBe(1000000);
    }
  });

  it('switches scheduled cards and counts at publication time without a worker', async () => {
    try {
      vi.setSystemTime(new Date(timestamp.getTime() + 86400000));
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: `dashboard-${users[0]}@example.test`,
          password: 'dashboard-synthetic-password',
        })
        .expect(200);
      const response = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${login.body.data.accessToken}`)
        .expect(200);
      expect(response.body.data.articleStatuses).toMatchObject({
        published: 2,
        scheduled: 0,
        drafts: 1,
      });
      const article = response.body.data.recentArticles.items.find(
        (item: { id: string }) => item.id === articleIds[1],
      );
      expect(article.status).toBe('PUBLISHED');
      expect(article.publicPath).toMatch(/^\/artikel\//);
      expect(response.body.data.recentChanges.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            resourceId: articleIds[1],
            changeType: 'PUBLISHED',
            occurredAt: new Date(timestamp.getTime() + 86400000).toISOString(),
          }),
        ]),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('derives changes only from existing timestamps and has no permanent deletion history or actor attribution', async () => {
    const response = await request(app.getHttpServer())
      .get(path + '/changes')
      .set(auth)
      .query({ limit: 100 })
      .expect(200);
    expect(response.body.data.mode).toBe('LATEST_STATE');
    const changes = response.body.data.items;
    expect(new Set(changes.map((item: { id: string }) => item.id)).size).toBe(
      changes.length,
    );
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          resourceId: bannerId,
          resourceType: 'BANNER',
          changeType: 'UPDATED',
        }),
        expect.objectContaining({
          resourceId: draftId,
          resourceType: 'DRAFT',
          changeType: 'SAVED',
        }),
        expect.objectContaining({
          resourceId: categories[0],
          resourceType: 'CATEGORY',
          changeType: 'CREATED',
        }),
      ]),
    );
    for (const item of changes) {
      expect(item).not.toHaveProperty('actor');
      expect(item).not.toHaveProperty('payload');
    }
    const disposable = await db.articleTag.create({
      data: {
        name: `Disposable ${randomUUID()}`,
        normalizedName: randomUUID(),
        slug: randomUUID(),
      },
    });
    await db.articleTag.delete({ where: { id: disposable.id } });
    const read = await request(app.getHttpServer())
      .get(path + '/changes')
      .set(auth)
      .query({ limit: 100 })
      .expect(200);
    expect(
      read.body.data.items.some(
        (item: { resourceId: string }) => item.resourceId === disposable.id,
      ),
    ).toBe(false);
  });

  it.each([
    ['', { recentArticlesLimit: 0 }],
    ['', { tagsLimit: 21 }],
    ['', { changesLimit: 'bad' }],
    ['', { author: 'someone' }],
    ['/articles', { page: 0 }],
    ['/articles', { limit: 101 }],
    ['/changes', { limit: 0 }],
    ['/changes', { q: 'unsupported' }],
  ])('validates dashboard%s query %j', async (suffix, query) => {
    const result = await request(app.getHttpServer())
      .get(path + suffix)
      .set(auth)
      .query(query)
      .expect(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
  });
});
