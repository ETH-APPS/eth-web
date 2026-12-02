import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import sharp from 'sharp';
import { AppModule } from '../src/app.module.js';
import { ArticleObjectStorage } from '../src/articles/article-object-storage.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { hashPassword } from '../src/auth/password.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { configureHttp } from '../src/http/configure-http.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';
import type { CreateArticleDto } from '../src/articles/dto/create-article.dto.js';

class FakeStorage {
  readonly objects = new Set<string>();
  objectKey(folder: string, filename: string) {
    return `articles/test/${folder}/${filename}`;
  }
  publicUrl(key: string) {
    return `https://cdn.example.test/${key}`;
  }
  async put(key: string) {
    this.objects.add(key);
  }
  async remove(key: string) {
    this.objects.delete(key);
  }
}

describe('Article management regressions', () => {
  let app: NestExpressApplication;
  let db: PrismaService;
  let passwordHash: string;
  let storage: FakeStorage;
  let image: Buffer;
  let ownerId: string;
  let otherId: string;
  let auth: { Authorization: string };
  let otherAuth: { Authorization: string };
  let noPermissionAuth: { Authorization: string };
  let input: Pick<CreateArticleDto, keyof CreateArticleDto>;
  let bodyMediaId: string;
  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const tagIds: string[] = [];

  beforeAll(async () => {
    if (
      !process.env.DATABASE_URL ||
      !new URL(process.env.DATABASE_URL).pathname.endsWith('_test')
    ) {
      throw new Error('API tests require a dedicated *_test database');
    }
    storage = new FakeStorage();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ArticleObjectStorage)
      .useValue(storage)
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    await configureLogging(app);
    configureHttp(app);
    setupApiDocs(app);
    await app.init();
    db = app.get(PrismaService);
    passwordHash = await hashPassword('article-test-password');
    image = await sharp({
      create: { width: 32, height: 24, channels: 3, background: '#c3312f' },
    })
      .png()
      .toBuffer();
  });

  async function createUser(permission = true) {
    const key = randomUUID();
    const user = await db.user.create({
      data: {
        email: `article-review-${key}@example.test`,
        firstName: 'Writer',
        passwordHash,
        ...(permission
          ? {
              permissionGrants: {
                create: { permission: 'CMS_ACCESS' as const },
              },
            }
          : {}),
        authorProfile: {
          create: {
            slug: `writer-${key}`,
            jobTitle: 'Writer',
            bio: 'Test author',
            linkedinUrl: 'https://example.test/',
          },
        },
      },
    });
    userIds.push(user.id);
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password: 'article-test-password' })
      .expect(200);
    return {
      user,
      auth: { Authorization: `Bearer ${response.body.data.accessToken}` },
    };
  }

  beforeEach(async () => {
    const owner = await createUser();
    const other = await createUser();
    const denied = await createUser(false);
    ownerId = owner.user.id;
    otherId = other.user.id;
    auth = owner.auth;
    otherAuth = other.auth;
    noPermissionAuth = denied.auth;
    const key = randomUUID();
    const category = await db.articleCategory.create({
      data: {
        name: `Category ${key}`,
        normalizedName: `category ${key}`,
        slug: `category-${key}`,
      },
    });
    const tag = await db.articleTag.create({
      data: {
        name: `Tag ${key}`,
        normalizedName: `tag ${key}`,
        slug: `tag-${key}`,
      },
    });
    categoryIds.push(category.id);
    tagIds.push(tag.id);
    const media = [];
    for (const kind of [
      'ARTICLE_COVER',
      'ARTICLE_BODY',
      'BANNER_ILLUSTRATION',
    ] as const) {
      media.push(
        await db.mediaAsset.create({
          data: {
            kind,
            objectKey: `${key}/${kind}`,
            publicUrl: `https://cdn.example.test/${key}/${kind}.png`,
            sizeBytes: image.length,
            mimeType: 'image/png',
            width: 32,
            height: 24,
            uploadedById: kind === 'BANNER_ILLUSTRATION' ? otherId : ownerId,
          },
        }),
      );
    }
    bodyMediaId = media[1]!.id;
    const banner = await db.articleBanner.create({
      data: {
        title: 'Shared banner',
        description: 'Shared description',
        imageMediaId: media[2]!.id,
        createdById: otherId,
      },
    });
    input = {
      title: 'Original article',
      slug: `article-${key}`,
      metaDescription: 'Article description',
      coverMediaId: media[0]!.id,
      coverImageAlt: 'Cover',
      bodyHtml: '<p>Original body.</p>',
      keyPoints: ['Point'],
      categoryId: category.id,
      tagIds: [tag.id],
      bannerId: banner.id,
    };
  });

  afterAll(async () => {
    if (db) {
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
      await db.articleCategory.deleteMany({
        where: { id: { in: categoryIds } },
      });
      await db.articleTag.deleteMany({ where: { id: { in: tagIds } } });
      await db.refreshSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app?.close();
  });

  async function createArticle() {
    const response = await request(app.getHttpServer())
      .post('/cms/articles')
      .set(auth)
      .send(input)
      .expect(201);
    return response.body.data.id as string;
  }
  async function createDraft(payload: object = input) {
    const response = await request(app.getHttpServer())
      .post('/cms/article-drafts')
      .set(auth)
      .send(payload)
      .expect(201);
    return response.body.data as { id: string; version: number };
  }

  it('saves incomplete drafts, applies version locking, and hides other authors drafts', async () => {
    const draft = await createDraft({ title: 'Incomplete' });
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(0);
    const updates = await Promise.all(
      ['First', 'Second'].map((title) =>
        request(app.getHttpServer())
          .put(`/cms/article-drafts/${draft.id}`)
          .set(auth)
          .send({ title, version: 1 }),
      ),
    );
    expect(
      updates.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    const list = await request(app.getHttpServer())
      .get('/cms/article-drafts')
      .set(auth)
      .expect(200);
    expect(list.body.data).toEqual([
      expect.objectContaining({ id: draft.id, version: 2 }),
    ]);
    expect(list.body.data[0]).not.toHaveProperty('payload');
    for (const method of ['get', 'put', 'delete'] as const) {
      await request(app.getHttpServer())
        [method](`/cms/article-drafts/${draft.id}`)
        .set(otherAuth)
        .send({ version: 2 })
        .expect(404);
    }
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(otherAuth)
      .send({ version: 2 })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: 2 })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: 1 })
      .expect(409);
    await request(app.getHttpServer())
      .delete(`/cms/article-drafts/${draft.id}`)
      .set(auth)
      .expect(204);
    await request(app.getHttpServer())
      .get(`/cms/article-drafts/${draft.id}`)
      .set(auth)
      .expect(404);
  });

  it.each([
    ['get', '/cms/articles'],
    ['get', '/cms/article-drafts'],
    ['post', '/cms/article-drafts'],
    ['get', '/cms/article-drafts/id'],
    ['put', '/cms/article-drafts/id'],
    ['delete', '/cms/article-drafts/id'],
    ['post', '/cms/article-drafts/id/publish'],
    ['post', '/cms/articles/id/draft'],
  ] as const)('protects %s %s before handling input', async (method, path) => {
    await request(app.getHttpServer())[method](path).expect(401);
    await request(app.getHttpServer())
      [method](path)
      .set(noPermissionAuth)
      .expect(403);
  });

  it('publishes complete drafts atomically and keeps drafts when publication fails', async () => {
    const draft = await createDraft();
    const result = await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: draft.version })
      .expect(200);
    expect(result.body.data.slug).toBe(input.slug);
    expect(
      await db.articleDraft.findUnique({ where: { id: draft.id } }),
    ).toBeNull();
    await request(app.getHttpServer())
      .get(`/articles/${input.slug}`)
      .expect(200);
    const duplicate = await createDraft();
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${duplicate.id}/publish`)
      .set(auth)
      .send({ version: 1 })
      .expect(409);
    expect(
      await db.articleDraft.findUnique({ where: { id: duplicate.id } }),
    ).not.toBeNull();
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(1);
  });

  it('makes a scheduled article public at its stored time and updates CMS status without a job', async () => {
    const scheduledAt = new Date(Date.now() + 60_000).toISOString();
    const server = app.getHttpServer();
    const result = await request(server)
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, scheduledAt })
      .expect(201);
    expect(result.body.data.publishedAt).toBe(scheduledAt);
    const category = await db.articleCategory.findUniqueOrThrow({
      where: { id: input.categoryId },
    });
    try {
      for (const isPublic of [false, true]) {
        vi.setSystemTime(
          new Date(Date.parse(scheduledAt) - (isPublic ? 0 : 1)),
        );
        const list = await request(server)
          .get('/articles')
          .query({ category: category.slug })
          .expect(200);
        expect(list.body.data.pagination.total).toBe(isPublic ? 1 : 0);
        const homepage = await request(server)
          .get('/article-homepage')
          .expect(200);
        expect(
          JSON.stringify(homepage.body.data.categories).includes(category.slug),
        ).toBe(isPublic);
        await request(server)
          .get(`/articles/${input.slug}`)
          .expect(isPublic ? 200 : 404);
        const cms = await request(server)
          .get('/cms/articles')
          .set(auth)
          .query({ category: category.slug })
          .expect(200);
        expect(cms.body.data.items).toMatchObject([
          {
            slug: input.slug,
            publishedAt: scheduledAt,
            status: isPublic ? 'PUBLISHED' : 'SCHEDULED',
          },
        ]);
        expect(cms.body.data.stats).toMatchObject({
          published: isPublic ? 1 : 0,
          scheduled: isPublic ? 0 : 1,
          categories: expect.arrayContaining([
            expect.objectContaining({
              id: category.id,
              scheduled: isPublic ? 0 : 1,
            }),
          ]),
        });
        const other = await request(server)
          .get('/cms/articles')
          .set(otherAuth)
          .query({ category: category.slug })
          .expect(200);
        expect(other.body.data.items).toEqual([]);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects past, malformed and offset-less scheduling input', async () => {
    const server = app.getHttpServer();
    for (const [scheduledAt, code] of [
      ['2000-01-01T00:00:00Z', 'MUST_BE_FUTURE'],
      ['2099-01-01T09:00:00', 'INVALID_FORMAT'],
      ['2099-02-30T09:00:00+07:00', 'INVALID_VALUE'],
      [null, 'REQUIRED'],
    ]) {
      const res = await request(server)
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, scheduledAt })
        .expect(400);
      expect(res.body.error.fields.scheduledAt).toContain(code);
    }
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(0);
  });

  it('schedules new drafts atomically but does not schedule edits or revision drafts', async () => {
    const server = app.getHttpServer();
    const scheduledAt = '2099-11-04T09:30:00+07:00';
    const draft = await createDraft();
    await request(server)
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: draft.version, scheduledAt: '2000-01-01T00:00:00Z' })
      .expect(400);
    const result = await request(server)
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: draft.version, scheduledAt })
      .expect(200);
    expect(result.body.data.publishedAt).toBe('2099-11-04T02:30:00.000Z');
    expect(
      await db.articleDraft.findUnique({ where: { id: draft.id } }),
    ).toBeNull();
    await request(server).get(`/articles/${input.slug}`).expect(404);

    const live = await request(server)
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, slug: `${input.slug}-live` })
      .expect(201);
    const liveId = live.body.data.id as string;
    await request(server)
      .put(`/cms/articles/${liveId}`)
      .set(auth)
      .send({ ...input, slug: live.body.data.slug, scheduledAt })
      .expect(400);
    const revision = await request(server)
      .post(`/cms/articles/${liveId}/draft`)
      .set(auth)
      .expect(200);
    const rejected = await request(server)
      .post(`/cms/article-drafts/${revision.body.data.id}/publish`)
      .set(auth)
      .send({ version: revision.body.data.version, scheduledAt })
      .expect(400);
    expect(rejected.body.error.fields.scheduledAt).toEqual([
      'NEW_ARTICLE_ONLY',
    ]);
    await request(server)
      .get(`/cms/article-drafts/${revision.body.data.id}`)
      .set(auth)
      .expect(200);
    await request(server).get(`/articles/${live.body.data.slug}`).expect(200);
  });

  it('rejects stale revision publication and preserves the newer live article', async () => {
    const id = await createArticle();
    const revisions = await Promise.all(
      [0, 1].map(() =>
        request(app.getHttpServer())
          .post(`/cms/articles/${id}/draft`)
          .set(auth)
          .expect(200),
      ),
    );
    expect(revisions[0]!.body.data.id).toBe(revisions[1]!.body.data.id);
    const draft = revisions[0]!.body.data as { id: string; version: number };
    await request(app.getHttpServer())
      .put(`/cms/articles/${id}`)
      .set(auth)
      .send({
        ...input,
        title: 'New live article',
        bodyHtml: '<p>New live body.</p>',
      })
      .expect(200);
    const conflict = await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: draft.version })
      .expect(409);
    expect(conflict.body.error.code).toBe('ARTICLE_REVISION_CONFLICT');
    expect(
      await db.articleDraft.findUnique({ where: { id: draft.id } }),
    ).not.toBeNull();
    expect(await db.article.findUnique({ where: { id } })).toMatchObject({
      title: 'New live article',
      bodyHtml: '<p>New live body.</p>',
    });
    await request(app.getHttpServer())
      .delete(`/cms/article-drafts/${draft.id}`)
      .set(auth)
      .expect(204);
    const fresh = await request(app.getHttpServer())
      .post(`/cms/articles/${id}/draft`)
      .set(auth)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${fresh.body.data.id}/publish`)
      .set(auth)
      .send({ version: 1 })
      .expect(200);
    expect(await db.article.findUnique({ where: { id } })).toMatchObject({
      title: 'New live article',
      revision: 3,
    });
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(1);
  });

  it('blocks legacy revision drafts without a trustworthy base revision', async () => {
    const id = await createArticle();
    const draft = await db.articleDraft.create({
      data: { authorId: ownerId, articleId: id, payload: { ...input } },
    });
    const response = await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: 1 })
      .expect(409);
    expect(response.body.error.code).toBe('ARTICLE_REVISION_CONFLICT');
  });

  it('keeps published slugs fixed for direct edits and revision drafts', async () => {
    const id = await createArticle();
    const changed = { ...input, slug: `changed-${randomUUID()}` };
    const response = await request(app.getHttpServer())
      .put(`/cms/articles/${id}`)
      .set(auth)
      .send(changed)
      .expect(409);
    expect(response.body.error.code).toBe('ARTICLE_SLUG_IMMUTABLE');
    const revision = await request(app.getHttpServer())
      .post(`/cms/articles/${id}/draft`)
      .set(auth)
      .expect(200);
    await request(app.getHttpServer())
      .put(`/cms/article-drafts/${revision.body.data.id}`)
      .set(auth)
      .send({ ...changed, version: 1 })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${revision.body.data.id}/publish`)
      .set(auth)
      .send({ version: 2 })
      .expect(409);
    await request(app.getHttpServer())
      .get(`/articles/${input.slug}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/articles/${changed.slug}`)
      .expect(404);
  });

  it.each(['not-a-uuid', randomUUID()])(
    'reports invalid body media reference %s without making a draft unreadable',
    async (id) => {
      const payload = {
        ...input,
        bodyHtml: `<p>Body</p><img data-media-id="${id}" alt="Image">`,
      };
      const direct = await request(app.getHttpServer())
        .post('/cms/articles')
        .set(auth)
        .send(payload)
        .expect(400);
      expect(direct.body.error.fields.bodyHtml).toEqual([
        'INVALID_MEDIA_REFERENCE',
      ]);
      const draft = await createDraft(payload);
      await request(app.getHttpServer())
        .get(`/cms/article-drafts/${draft.id}`)
        .set(auth)
        .expect(200);
      const published = await request(app.getHttpServer())
        .post(`/cms/article-drafts/${draft.id}/publish`)
        .set(auth)
        .send({ version: 1 })
        .expect(400);
      expect(published.body.error.fields.bodyHtml).toEqual([
        'INVALID_MEDIA_REFERENCE',
      ]);
    },
  );

  it('enriches owned body images and reusable banners created by another author', async () => {
    const payload = {
      ...input,
      bodyHtml: `<p>Body</p><img data-media-id="${bodyMediaId}" alt="Image">`,
    };
    const draft = await createDraft(payload);
    const response = await request(app.getHttpServer())
      .get(`/cms/article-drafts/${draft.id}`)
      .set(auth)
      .expect(200);
    expect(response.body.data.payload.banner.id).toBe(input.bannerId);
    expect(response.body.data.payload.bodyHtml).toContain(
      'https://cdn.example.test/',
    );
    const list = await request(app.getHttpServer())
      .get('/cms/articles')
      .set(auth)
      .expect(200);
    expect(list.body.data.items[0].banner.id).toBe(input.bannerId);
    expect(list.body.data.items[0]).not.toHaveProperty('payload');
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: 1 })
      .expect(200);
  });

  it.each(['title', 'metaDescription', 'coverImageAlt'] as const)(
    'rejects whitespace in required article %s',
    async (field) => {
      const response = await request(app.getHttpServer())
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, [field]: '   ' })
        .expect(400);
      expect(response.body.error.fields[field]).toEqual(['REQUIRED']);
      const draft = await createDraft({ ...input, [field]: '   ' });
      await request(app.getHttpServer())
        .post(`/cms/article-drafts/${draft.id}/publish`)
        .set(auth)
        .send({ version: 1 })
        .expect(400);
    },
  );

  it('rejects blank banner text before uploading or replacing media', async () => {
    const before = storage.objects.size;
    for (const field of ['title', 'description']) {
      const create = request(app.getHttpServer())
        .post('/cms/banners')
        .set(auth)
        .field('title', field === 'title' ? '   ' : 'Valid')
        .field('description', field === 'description' ? '   ' : 'Valid');
      const response = await create
        .attach('image', image, {
          filename: 'banner.png',
          contentType: 'image/png',
        })
        .expect(400);
      expect(response.body.error.fields[field]).toEqual(['REQUIRED']);
      await request(app.getHttpServer())
        .put(`/cms/banners/${input.bannerId}`)
        .set(auth)
        .field('title', field === 'title' ? '   ' : 'Valid')
        .field('description', field === 'description' ? '   ' : 'Valid')
        .expect(400);
    }
    expect(storage.objects.size).toBe(before);
  });

  it('rejects truncated images whose metadata is readable but pixels are corrupt', async () => {
    const truncated = image.subarray(0, 80);
    expect((await sharp(truncated).metadata()).width).toBe(32);
    const before = storage.objects.size;
    const response = await request(app.getHttpServer())
      .post('/cms/articles/assets')
      .set(auth)
      .field('kind', 'ARTICLE_COVER')
      .attach('file', truncated, {
        filename: 'broken.png',
        contentType: 'image/png',
      })
      .expect(400);
    expect(response.body.error.fields.file).toEqual(['INVALID_IMAGE']);
    expect(
      await db.mediaAsset.count({ where: { uploadedById: ownerId } }),
    ).toBe(2);
    expect(storage.objects.size).toBe(before);
  });

  it('accepts large HTML within the documented limit and enforces DTO and request limits', async () => {
    const bodyHtml = `<p>${'文'.repeat(499993)}</p>`;
    const draft = await createDraft({ ...input, bodyHtml });
    const published = await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: 1 })
      .expect(200);
    expect(published.body.data.slug).toBe(input.slug);
    await request(app.getHttpServer())
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, slug: `large-${randomUUID()}`, bodyHtml })
      .expect(201);
    await request(app.getHttpServer())
      .post('/cms/article-drafts')
      .set(auth)
      .send({ bodyHtml: 'a'.repeat(500001) })
      .expect(400);
    await request(app.getHttpServer())
      .post('/cms/article-drafts')
      .set(auth)
      .send({ bodyHtml: 'a'.repeat(4 * 1024 * 1024) })
      .expect(413);
  });

  it('paginates combined cards deterministically and applies identical filters and statistics', async () => {
    const id = await createArticle();
    const draft = await createDraft();
    const category = await db.articleCategory.findUniqueOrThrow({
      where: { id: input.categoryId },
    });
    const tag = await db.articleTag.findUniqueOrThrow({
      where: { id: input.tagIds[0] },
    });
    const author = await db.authorProfile.findUniqueOrThrow({
      where: { userId: ownerId },
    });
    await createDraft({ title: 'Uncategorized' });
    await db.articleDraft.create({
      data: { authorId: otherId, title: 'Hidden', payload: {} },
    });
    const tied = new Date('2026-01-01');
    await db.article.update({ where: { id }, data: { updatedAt: tied } });
    await db.articleDraft.update({
      where: { id: draft.id },
      data: { updatedAt: tied },
    });
    for (const query of [
      { category: category.slug },
      { tag: tag.slug },
      { author: author.slug, category: category.slug },
      { q: tag.name.toUpperCase() },
      { q: ' original ' },
    ]) {
      const response = await request(app.getHttpServer())
        .get('/cms/articles')
        .set(auth)
        .query({ ...query, limit: 1 })
        .expect(200);
      expect(response.body.data.pagination).toEqual({
        page: 1,
        limit: 1,
        total: 2,
        totalPages: 2,
      });
      expect(response.body.data.stats).toMatchObject({
        draft: 1,
        published: 1,
      });
      expect(
        response.body.data.stats.categories.find(
          (value: { id: string }) => value.id === category.id,
        ),
      ).toMatchObject({ published: 1, drafts: 1 });
      const second = await request(app.getHttpServer())
        .get('/cms/articles')
        .set(auth)
        .query({ ...query, limit: 1, page: 2 })
        .expect(200);
      const expected = [id, draft.id].sort((a, b) => b.localeCompare(a));
      expect([
        response.body.data.items[0].id,
        second.body.data.items[0].id,
      ]).toEqual(expected);
      for (const item of [
        response.body.data.items[0],
        second.body.data.items[0],
      ]) {
        expect(item).not.toHaveProperty('bodyHtml');
        expect(item).not.toHaveProperty('payload');
      }
    }
    for (const query of [
      { tag: 'missing-tag' },
      { author: 'another-author' },
      { category: 'missing-category' },
      { q: '%' },
      { q: '_' },
      { q: '\\' },
      { q: "' OR 1=1 --" },
    ]) {
      const response = await request(app.getHttpServer())
        .get('/cms/articles')
        .set(auth)
        .query(query)
        .expect(200);
      expect(response.body.data.items).toEqual([]);
      expect(response.body.data.pagination).toMatchObject({
        total: 0,
        totalPages: 0,
      });
      expect(response.body.data.stats).toMatchObject({
        draft: 0,
        published: 0,
      });
    }
    const beyond = await request(app.getHttpServer())
      .get('/cms/articles')
      .set(auth)
      .query({ page: 20 })
      .expect(200);
    expect(beyond.body.data.items).toEqual([]);
    expect(beyond.body.data.pagination).toMatchObject({ page: 20, total: 3 });
    await request(app.getHttpServer())
      .get('/cms/articles')
      .set(auth)
      .query({ unexpected: 'value' })
      .expect(400);
  });

  it('treats wildcard characters literally in both published and draft titles', async () => {
    input.title = '100%_\\ literal';
    await createArticle();
    await createDraft();
    for (const q of ['%', '_', '\\']) {
      const response = await request(app.getHttpServer())
        .get('/cms/articles')
        .set(auth)
        .query({ q })
        .expect(200);
      expect(
        response.body.data.items
          .map((item: { status: string }) => item.status)
          .sort((a: string, b: string) => a.localeCompare(b)),
      ).toEqual(['DRAFT', 'PUBLISHED']);
    }
  });

  it('documents both CMS card variants, pagination, statistics and validation errors', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    const schemas = response.body.components.schemas;
    expect(
      response.body.paths['/cms/articles'].get.responses['200'].schema ??
        response.body.paths['/cms/articles'].get.responses['200'].content[
          'application/json'
        ].schema,
    ).toHaveProperty('properties.data');
    expect(
      response.body.paths['/cms/articles'].get.responses['400'],
    ).toBeDefined();
    expect(
      schemas.CmsArticleListResponseDto.properties.items.items.oneOf,
    ).toHaveLength(2);
    expect(schemas.CmsArticleListResponseDto.properties).toHaveProperty(
      'stats',
    );
    expect(schemas.CmsDraftCardResponseDto.properties).not.toHaveProperty(
      'payload',
    );
    expect(schemas.CmsArticleCardResponseDto.properties.status.enum).toContain(
      'SCHEDULED',
    );
    for (const dto of [
      schemas.PublishNewArticleDto,
      schemas.PublishArticleDraftDto,
    ]) {
      expect(dto.properties.scheduledAt.format).toBe('date-time');
      expect(dto.required).not.toContain('scheduledAt');
    }
  });
});
