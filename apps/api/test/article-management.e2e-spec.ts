import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import sharp from 'sharp';
import { AppModule } from '../src/app.module.js';
import { ArticleObjectStorage } from '../src/articles/article-object-storage.js';
import { ArticleBodyService } from '../src/articles/article-body.service.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { hashPassword } from '../src/auth/password.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { configureHttp } from '../src/http/configure-http.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';
import type { CreateArticleDto } from '../src/articles/dto/create-article.dto.js';

const faq = {
  subtitle: '  Seputar pengiriman  ',
  description: 'Panduan ekspor & impor',
  items: [
    {
      question: '  Apa itu kargo udara?  ',
      answerHtml:
        '<p><strong>Cepat</strong> dan <em>praktis</em>.<br><a href="/artikel/panduan?a=1&amp;b=2" target="_self" rel="opener">Baca panduan</a></p>',
    },
    {
      question: 'Dokumen apa saja?',
      answerHtml:
        '<ul><li><a href="https://example.test/docs">Dokumen</a></li></ul><ol><li>Airwaybill ✈️</li></ol>',
    },
  ],
};

const ordinaryLink =
  '<a href="/panduan" target="_blank" rel="noopener noreferrer">Referensi</a>';
const nofollowLink = ordinaryLink.replace(
  'noreferrer"',
  'noreferrer nofollow"',
);
const ordinaryBody = `<p>${ordinaryLink} ${ordinaryLink}</p>`;
const nofollowBody = `<p>${nofollowLink} ${ordinaryLink}</p>`;
const sponsoredLink = ordinaryLink.replace(
  'noreferrer"',
  'noreferrer sponsored"',
);
const qualifiedLink = ordinaryLink.replace(
  'noreferrer"',
  'noreferrer nofollow sponsored"',
);
const qualifiedBody = `<p>${qualifiedLink} ${sponsoredLink} ${nofollowLink} ${ordinaryLink}</p>`;
const bodyRelTokens = ['noopener', 'noreferrer', 'nofollow', 'sponsored'];
const relVariants = Array.from({ length: 16 }, (_, mask) =>
  bodyRelTokens.filter((_token, bit) => mask & (1 << bit)).join(' '),
);

class FakeStorage {
  readonly rejectedDeletes = new Set<string>();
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
    if (this.rejectedDeletes.has(key))
      throw new Error('Simulated storage failure');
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
  let input: Omit<CreateArticleDto, 'faq'>;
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
    // The CMS now lists the shared workspace, so previous cases cannot leave
    // their article cards in the next case's pagination/statistics fixtures.
    await db.articleDraft.deleteMany({ where: { authorId: { in: userIds } } });
    await db.article.deleteMany({ where: { authorId: { in: userIds } } });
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

  it('lets another CMS member collaborate on articles, drafts and shared media while preserving the original author', async () => {
    const http = request(app.getHttpServer());
    const id = await createArticle();
    const articlePath = `/cms/articles/${id}`;
    const publicPath = `/articles/${input.slug}`;
    const teammateMedia = await db.mediaAsset.create({
      data: {
        kind: 'ARTICLE_BODY',
        uploadedById: otherId,
        objectKey: `shared/${randomUUID()}.png`,
        publicUrl: 'https://cdn.example.test/team.png',
        mimeType: 'image/png',
        sizeBytes: 100,
        width: 32,
        height: 24,
      },
    });
    const author = await db.authorProfile.findUniqueOrThrow({
      where: { userId: ownerId },
    });
    const teamList = await http
      .get('/cms/articles')
      .set(otherAuth)
      .query({ author: author.slug })
      .expect(200);
    expect(
      teamList.body.data.items.map((item: { id: string }) => item.id),
    ).toContain(id);
    const first = await http
      .post(`${articlePath}/draft`)
      .set(otherAuth)
      .expect(200);
    const existing = await http
      .post(`${articlePath}/draft`)
      .set(auth)
      .expect(200);
    expect(existing.body.data.id).toBe(first.body.data.id);
    expect(first.body.data.authorId).toBe(ownerId);
    const draftPath = `/cms/article-drafts/${first.body.data.id}`;
    const bodyHtml = `<p>Shared revision.</p><img data-media-id="${bodyMediaId}" alt="Original image"><img data-media-id="${teammateMedia.id}" alt="Team image">`;
    const edited = await http
      .put(draftPath)
      .set(otherAuth)
      .send({
        ...input,
        title: 'Team revision',
        bodyHtml,
        version: first.body.data.version,
      })
      .expect(200);
    expect(edited.body.data.authorId).toBe(ownerId);
    const opened = await http.get(draftPath).set(otherAuth).expect(200);
    expect(opened.body.data.payload.bodyHtml).toContain(
      'https://cdn.example.test/team.png',
    );
    expect((await http.get(publicPath).expect(200)).body.data.title).toBe(
      input.title,
    );
    const published = await http
      .post(`${draftPath}/publish`)
      .set(otherAuth)
      .send({ version: edited.body.data.version })
      .expect(200);
    expect(published.body.data).toMatchObject({
      title: 'Team revision',
      author: { id: ownerId },
    });
    expect(
      (await http.get(articlePath).set(otherAuth).expect(200)).body.data
        .bodyHtml,
    ).toContain('Team image');
    await http.get(draftPath).set(auth).expect(404);
    await http.delete(articlePath).set(noPermissionAuth).expect(403);
    await http.delete(articlePath).set(otherAuth).expect(204);
    await http.get(publicPath).expect(404);

    const draft = await createDraft({
      ...input,
      slug: `shared-new-${randomUUID()}`,
    });
    const created = await http
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(otherAuth)
      .send({ version: draft.version })
      .expect(200);
    expect(created.body.data.author.id).toBe(ownerId);
    const originalAuthor = await db.article.findUniqueOrThrow({
      where: { id: created.body.data.id },
    });
    expect(originalAuthor.authorId).toBe(ownerId);
  });

  it('normalizes body rel tokens per anchor and treats a toggle as a content edit', async () => {
    const http = request(app.getHttpServer());
    const attrs = [
      '',
      ' rel=""',
      ' rel="nofollow"',
      ' rel="UGC\tNOFOLLOW\n nofollow&#12;opener sponsored follow"',
      ' rel="nofollowed x-nofollow"',
      ' rel="nofollow&#160;ugc"',
      ' rel="sponsored"',
      ' rel="SPONSORED\t sponsored\nfollow opener"',
      ' rel="sponsored-link x-sponsored"',
      ' rel="sponsored&#160;nofollow"',
      ' rel="NoOpEnEr"',
      ' rel="noreferrer"',
      ' rel="SPONSORED noreferrer NOOPENER noreferrer nofollow"',
    ];
    const linkWithRel = (rel: string) =>
      ordinaryLink.replace('noopener noreferrer', rel);
    const raw = `<p>${attrs.map((rel) => `<a href="/panduan" target="_self"${rel}>Referensi</a>`).join(' ')}</p>`;
    const expected = `<p>${['noopener noreferrer', '', 'nofollow', 'nofollow sponsored', '', '', 'sponsored', 'sponsored', '', '', 'noopener', 'noreferrer', 'noopener noreferrer nofollow sponsored'].map(linkWithRel).join(' ')}</p>`;
    const created = await http
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, bodyHtml: raw })
      .expect(201);
    const id = created.body.data.id as string;
    const publicPath = `/articles/${input.slug}`;
    expect((await http.get(publicPath).expect(200)).body.data.bodyHtml).toBe(
      expected,
    );
    const baseline = new Date('2020-01-01T00:00:00Z');
    expect(
      (
        await db.article.update({
          where: { id },
          data: { updatedAt: baseline },
        })
      ).bodyHtml,
    ).toBe(expected);

    const mutPath = `/cms/articles/${id}`;
    await http
      .put(mutPath)
      .set(auth)
      .send({ ...input, bodyHtml: expected })
      .expect(200);
    expect((await http.get(publicPath).expect(200)).body.data.updatedAt).toBe(
      baseline.toISOString(),
    );
    const toggled = expected.replace(
      linkWithRel('nofollow sponsored'),
      linkWithRel('nofollow'),
    );
    await http
      .put(mutPath)
      .set(auth)
      .send({ ...input, bodyHtml: toggled })
      .expect(200);
    expect(await db.article.findUniqueOrThrow({ where: { id } })).toMatchObject(
      { bodyHtml: toggled, revision: 3 },
    );
    const detail = await http.get(publicPath).expect(200);
    expect(detail.body.data.bodyHtml).toBe(toggled);
    expect(Date.parse(detail.body.data.updatedAt)).toBeGreaterThan(
      baseline.getTime(),
    );
  });

  it.each(
    relVariants.map((rel) => [
      rel || 'no rel tokens',
      ordinaryBody.replace('rel="noopener noreferrer"', `rel="${rel}"`),
    ]),
  )(
    'publishes %s from a reopened new draft and removes it only when a revision publishes',
    async (_label, bodyHtml) => {
      const http = request(app.getHttpServer());
      const draft = await createDraft({ ...input, bodyHtml: ordinaryBody });
      const path = `/cms/article-drafts/${draft.id}`;
      const saved = await http
        .put(path)
        .set(auth)
        .send({ ...input, bodyHtml, version: draft.version })
        .expect(200);
      expect(
        (await http.get(path).set(auth).expect(200)).body.data.payload.bodyHtml,
      ).toBe(bodyHtml);
      const live = await http
        .post(`${path}/publish`)
        .set(auth)
        .send({ version: saved.body.data.version })
        .expect(200);
      const articleId = live.body.data.id as string;
      const publicPath = `/articles/${input.slug}`;
      expect((await http.get(publicPath).expect(200)).body.data.bodyHtml).toBe(
        bodyHtml,
      );
      const revision = await http
        .post(`/cms/articles/${articleId}/draft`)
        .set(auth)
        .expect(200);
      expect(revision.body.data.payload.bodyHtml).toBe(bodyHtml);
      const revisionPath = `/cms/article-drafts/${revision.body.data.id}`;
      const edited = await http
        .put(revisionPath)
        .set(auth)
        .send({
          ...input,
          bodyHtml: ordinaryBody,
          version: revision.body.data.version,
        })
        .expect(200);
      const stale = await http
        .post(`${revisionPath}/publish`)
        .set(auth)
        .send({ version: revision.body.data.version })
        .expect(409);
      expect(stale.body.error.code).toBe('ARTICLE_DRAFT_VERSION_CONFLICT');
      expect(
        (await http.get(revisionPath).set(auth).expect(200)).body.data.payload
          .bodyHtml,
      ).toBe(ordinaryBody);
      expect((await http.get(publicPath).expect(200)).body.data.bodyHtml).toBe(
        bodyHtml,
      );
      await http
        .post(`${revisionPath}/publish`)
        .set(auth)
        .send({ version: edited.body.data.version })
        .expect(200);
      await http.get(revisionPath).set(auth).expect(404);
      expect(
        await db.article.findUniqueOrThrow({ where: { id: articleId } }),
      ).toMatchObject({ bodyHtml: ordinaryBody });
      expect((await http.get(publicPath).expect(200)).body.data.bodyHtml).toBe(
        ordinaryBody,
      );
    },
  );

  it('preserves the content modification timestamp for taxonomy, banner and unchanged content while advancing revision', async () => {
    const http = request(app.getHttpServer());
    const created = await http
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, faq })
      .expect(201);
    const id = created.body.data.id as string;
    const baseline = new Date('2020-01-01T00:00:00.000Z');
    const before = await db.article.update({
      where: { id },
      data: { updatedAt: baseline },
    });
    const draft = await http
      .post(`/cms/articles/${id}/draft`)
      .set(auth)
      .expect(200);
    const category = await http
      .post('/cms/categories')
      .set(auth)
      .send({ name: `Updated category ${randomUUID()}` })
      .expect(201);
    categoryIds.push(category.body.data.id);
    const banner = await http
      .post('/cms/banners')
      .set(auth)
      .field('title', 'Replacement banner')
      .field('description', 'Replacement description')
      .attach('image', image, {
        filename: 'banner.png',
        contentType: 'image/png',
      })
      .expect(201);
    const changes = [
      { title: `  ${input.title}  ` },
      { categoryId: category.body.data.id },
      { categoryId: category.body.data.id, tagIds: [] },
      {
        categoryId: category.body.data.id,
        tagIds: [],
        bannerId: banner.body.data.id,
      },
    ];
    for (const change of changes) {
      await http
        .put(`/cms/articles/${id}`)
        .set(auth)
        .send({ ...input, ...change, faq })
        .expect(200);
      const detail = await http.get(`/articles/${input.slug}`).expect(200);
      expect(detail.body.data.updatedAt).toBe(baseline.toISOString());
      expect(detail.body.data.publishedAt).toBe(
        before.publishedAt.toISOString(),
      );
    }
    const after = await db.article.findUniqueOrThrow({ where: { id } });
    expect(after.revision).toBe(before.revision + changes.length);
    expect(after.categoryId).toBe(category.body.data.id);
    expect(after.bannerId).toBe(banner.body.data.id);
    const list = await http.get('/cms/articles').set(auth).expect(200);
    expect(list.body.data.items).toContainEqual(
      expect.objectContaining({ id, updatedAt: baseline.toISOString() }),
    );
    const conflict = await http
      .post(`/cms/article-drafts/${draft.body.data.id}/publish`)
      .set(auth)
      .send({ version: draft.body.data.version })
      .expect(409);
    expect(conflict.body.error.code).toBe('ARTICLE_REVISION_CONFLICT');
  });

  it('preserves the content modification timestamp when only the publication schedule changes', async () => {
    const http = request(app.getHttpServer());
    const created = await http
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, scheduledAt: '2099-01-01T00:00:00Z' })
      .expect(201);
    const id = created.body.data.id as string;
    const baseline = new Date('2020-01-01T00:00:00.000Z');
    await db.article.update({ where: { id }, data: { updatedAt: baseline } });
    await http
      .put(`/cms/articles/${id}`)
      .set(auth)
      .send({ ...input, scheduledAt: '2099-02-01T00:00:00Z' })
      .expect(200);
    const detail = await http.get(`/cms/articles/${id}`).set(auth).expect(200);
    expect(detail.body.data.updatedAt).toBe(baseline.toISOString());
    expect(detail.body.data.publishedAt).toBe('2099-02-01T00:00:00.000Z');
  });

  it.each([
    'title',
    'metaDescription',
    'bodyHtml',
    'coverMediaId',
    'coverImageAlt',
    'keyPoints',
    'faq',
    'seoTitle',
    'seoDescription',
    'seoKeywords',
  ] as const)(
    'advances the content modification timestamp when %s changes',
    async (field) => {
      const id = await createArticle();
      const baseline = new Date('2020-01-01T00:00:00.000Z');
      await db.article.update({ where: { id }, data: { updatedAt: baseline } });
      const values: CreateArticleDto = {
        ...input,
        title: 'Updated title',
        metaDescription: 'Updated description',
        bodyHtml: '<p>Updated body.</p>',
        coverImageAlt: 'Updated cover description',
        keyPoints: ['Updated point'],
        faq,
        seoTitle: 'Updated SEO title',
        seoDescription: 'Updated SEO description',
        seoKeywords: ['updated keyword'],
      };
      if (field === 'coverMediaId') {
        const cover = await request(app.getHttpServer())
          .post('/cms/articles/assets')
          .set(auth)
          .field('kind', 'ARTICLE_COVER')
          .attach('file', image, {
            filename: 'cover.png',
            contentType: 'image/png',
          })
          .expect(201);
        values.coverMediaId = cover.body.data.id;
      }
      await request(app.getHttpServer())
        .put(`/cms/articles/${id}`)
        .set(auth)
        .send({ ...input, [field]: values[field] })
        .expect(200);
      const detail = await request(app.getHttpServer())
        .get(`/articles/${input.slug}`)
        .expect(200);
      expect(new Date(detail.body.data.updatedAt).getTime()).toBeGreaterThan(
        baseline.getTime(),
      );
    },
  );

  it.each(['tags', 'body'] as const)(
    'applies the content modification timestamp rule when publishing a %s revision',
    async (change) => {
      const id = await createArticle();
      const baseline = new Date('2020-01-01T00:00:00.000Z');
      await db.article.update({ where: { id }, data: { updatedAt: baseline } });
      const http = request(app.getHttpServer());
      const draft = await http
        .post(`/cms/articles/${id}/draft`)
        .set(auth)
        .expect(200);
      const saved = await http
        .put(`/cms/article-drafts/${draft.body.data.id}`)
        .set(auth)
        .send({
          ...input,
          version: draft.body.data.version,
          tagIds: [],
          ...(change === 'body' ? { bodyHtml: '<p>Revised body.</p>' } : {}),
        })
        .expect(200);
      const unchanged = await http.get(`/articles/${input.slug}`).expect(200);
      expect(unchanged.body.data.updatedAt).toBe(baseline.toISOString());
      await http
        .post(`/cms/article-drafts/${draft.body.data.id}/publish`)
        .set(auth)
        .send({ version: saved.body.data.version })
        .expect(200);
      const after = await db.article.findUniqueOrThrow({ where: { id } });
      if (change === 'body')
        expect(after.updatedAt.getTime()).toBeGreaterThan(baseline.getTime());
      else expect(after.updatedAt).toEqual(baseline);
      expect(after.revision).toBe(2);
    },
  );

  it('persists an independent ordered FAQ per article, with nullable details and lightweight lists', async () => {
    const http = request(app.getHttpServer());
    const first = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, faq })
        .expect(201)
    ).body.data;
    const secondFaq = {
      ...faq,
      subtitle: 'Artikel lain',
      items: [faq.items[1]!],
    };
    const second = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, slug: `faq-${randomUUID()}`, faq: secondFaq })
        .expect(201)
    ).body.data;
    const third = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, slug: `faq-${randomUUID()}` })
        .expect(201)
    ).body.data;
    expect(third.faq).toBeNull();
    expect(first.faq).toMatchObject({
      subtitle: 'Seputar pengiriman',
      description: faq.description,
    });
    expect(
      first.faq.items.map((item: { question: string }) => item.question),
    ).toEqual(['Apa itu kargo udara?', 'Dokumen apa saja?']);
    expect(first.faq.items[0].answerHtml).toBe(
      '<p><strong>Cepat</strong> dan <em>praktis</em>.<br /><a href="/artikel/panduan?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">Baca panduan</a></p>',
    );
    expect(first.faq.items[1].answerHtml).toContain(
      '<ol><li>Airwaybill ✈️</li></ol>',
    );
    expect(first.faq.items[1].answerHtml).toContain(
      'href="https://example.test/docs" target="_blank" rel="noopener noreferrer"',
    );
    for (const article of [first, second, third]) {
      const detail = await http.get(`/articles/${article.slug}`).expect(200);
      expect(detail.body.data.faq).toEqual(article.faq);
      expect(
        (await db.article.findUniqueOrThrow({ where: { id: article.id } })).faq,
      ).toEqual(article.faq);
    }
    expect(second.faq.items).toHaveLength(1);
    await createDraft({ ...input, faq });
    const category = await db.articleCategory.findUniqueOrThrow({
      where: { id: input.categoryId },
    });
    const list = await http
      .get('/articles')
      .query({ category: category.slug })
      .expect(200);
    expect(list.body.data.pagination.total).toBe(3);
    expect(
      list.body.data.items.find((item: { id: string }) => item.id === first.id),
    ).not.toHaveProperty('faq');
    const home = await http.get('/article-homepage').expect(200);
    expect(
      home.body.data.categories.find(
        (section: { category: { id: string } }) =>
          section.category.id === category.id,
      ).items,
    ).toHaveLength(3);
    expect(JSON.stringify(home.body.data)).not.toContain('"answerHtml"');
    const cms = await http
      .get('/cms/articles')
      .set(auth)
      .query({ category: category.slug })
      .expect(200);
    expect(cms.body.data.items).toHaveLength(4);
    expect(JSON.stringify(cms.body.data)).not.toContain('"faq"');
    const summaries = await http
      .get('/cms/article-drafts')
      .set(auth)
      .expect(200);
    expect(summaries.body.data[0]).not.toHaveProperty('payload');
  });

  it('keeps FAQ on old-client update, replaces it atomically, and clears it as SQL NULL', async () => {
    const http = request(app.getHttpServer());
    const created = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, faq })
        .expect(201)
    ).body.data;
    const path = `/cms/articles/${created.id}`;
    const before = await db.article.findUniqueOrThrow({
      where: { id: created.id },
    });
    const unchanged = await http
      .put(path)
      .set(auth)
      .send({ ...input, title: 'Judul baru' })
      .expect(200);
    expect(unchanged.body.data).toMatchObject({
      title: 'Judul baru',
      faq: created.faq,
    });
    const replacement = { ...faq, items: [...faq.items].reverse() };
    const replaced = await http
      .put(path)
      .set(auth)
      .send({ ...input, faq: replacement })
      .expect(200);
    expect(replaced.body.data.faq.items[0].question).toBe(
      faq.items[1]!.question,
    );
    const cleared = await http
      .put(path)
      .set(auth)
      .send({ ...input, faq: null })
      .expect(200);
    expect(cleared.body.data.faq).toBeNull();
    const after = await db.article.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(after.revision).toBe(before.revision + 3);
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
    const [row] = await db.$queryRaw<
      { sqlNull: boolean }[]
    >`SELECT faq IS NULL AS "sqlNull" FROM "Article" WHERE id = ${after.id}::uuid`;
    expect(row?.sqlNull).toBe(true);
    await http.delete(path).set(auth).expect(204);
    await http.get(`/articles/${input.slug}`).expect(404);
  });

  it('rejects invalid FAQ types, missing values, unknown keys and size limits with nested fields', async () => {
    const http = request(app.getHttpServer());
    const cases: [unknown, string, string?][] = [
      [[], 'faq'],
      ['FAQ', 'faq'],
      [false, 'faq'],
      [{ ...faq, unknown: 1 }, 'faq.unknown', 'UNKNOWN_FIELD'],
      [{ ...faq, subtitle: '  ' }, 'faq.subtitle', 'REQUIRED'],
      [{ ...faq, description: null }, 'faq.description'],
      [{ ...faq, description: 42 }, 'faq.description'],
      [
        { ...faq, description: 'a'.repeat(1001) },
        'faq.description',
        'MAX_LENGTH',
      ],
      [{ ...faq, subtitle: 'a'.repeat(181) }, 'faq.subtitle', 'MAX_LENGTH'],
      [{ ...faq, items: [] }, 'faq.items'],
      [{ ...faq, items: Array(21).fill(faq.items[0]) }, 'faq.items'],
      [{ ...faq, items: [true] }, 'faq.items.0'],
      [{ ...faq, items: [{}] }, 'faq.items.0.question', 'REQUIRED'],
      [
        { ...faq, items: [{ ...faq.items[0], extra: 'x' }] },
        'faq.items.0.extra',
        'UNKNOWN_FIELD',
      ],
      [
        { ...faq, items: [{ ...faq.items[0], question: '   ' }] },
        'faq.items.0.question',
        'REQUIRED',
      ],
      [
        { ...faq, items: [{ ...faq.items[0], question: 'x'.repeat(301) }] },
        'faq.items.0.question',
        'MAX_LENGTH',
      ],
      [
        { ...faq, items: [{ ...faq.items[0], answerHtml: 'x'.repeat(10001) }] },
        'faq.items.0.answerHtml',
        'MAX_LENGTH',
      ],
      [
        {
          ...faq,
          items: [{ ...faq.items[0], answerHtml: '<p>&nbsp;<br>&#32;</p>' }],
        },
        'faq.items.0.answerHtml',
        'REQUIRED',
      ],
    ];
    for (const [invalid, field, code] of cases) {
      const response = await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, faq: invalid })
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.fields[field]?.length).toBeGreaterThan(0);
      if (code) expect(response.body.error.fields[field]).toContain(code);
    }
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(0);
  });

  it('rejects unsupported tags, attributes and decoded unsafe links for FAQ answers', async () => {
    const http = request(app.getHttpServer());
    const invalidAnswers = [
      '<script>test</script>',
      '<h2>Heading</h2>',
      '<img alt="X">',
      '<table><tr><td>X</td></tr></table>',
      '<p style="color:red">Text</p>',
      '<p onclick="test">Text</p>',
      '<a href="/ok" title="x">Text</a>',
      ...[
        'javascript:test',
        'data:text/plain,test',
        'vbscript:test',
        '//example.test',
        '/\\example.test',
        '/with space',
        '/&#9;example.test',
        '/&#127;example.test',
        'javascript&colon;test',
        '&#47;&#47;example.test',
        'https:///example.test',
      ].map((href) => `<a href="${href}">Text</a>`),
    ];
    for (const answerHtml of invalidAnswers) {
      const response = await http
        .post('/cms/articles')
        .set(auth)
        .send({
          ...input,
          faq: { ...faq, items: [{ question: 'A?', answerHtml }] },
        })
        .expect(400);
      expect(response.body.error.fields).toEqual({
        'faq.items.0.answerHtml': ['UNSUPPORTED_HTML'],
      });
    }
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(0);
  });

  it('keeps incomplete FAQ and raw editor HTML in drafts without exposing or publishing it', async () => {
    const http = request(app.getHttpServer());
    const incomplete = { items: [{ answerHtml: '<h2>Masih draf</h2>' }] };
    const draft = await createDraft({ ...input, faq: incomplete });
    const path = `/cms/article-drafts/${draft.id}`;
    await http.get(path).expect(401);
    await http.get(path).set(noPermissionAuth).expect(403);
    await http.get(path).set(otherAuth).expect(200);
    await http
      .put(path)
      .set(noPermissionAuth)
      .send({ version: 1, faq: null })
      .expect(403);
    await http.get(`/articles/${input.slug}`).expect(404);
    const read = await http.get(path).set(auth).expect(200);
    expect(read.body.data.payload.faq).toEqual(incomplete);

    const publish = () => http.post(`${path}/publish`).set(auth);
    const omitted = await http
      .put(path)
      .set(auth)
      .send({ ...input, version: 1 })
      .expect(200);
    expect(omitted.body.data.payload.faq).toEqual(incomplete);
    const invalid = await publish().send({ version: 2 }).expect(400);
    expect(invalid.body.error.fields['faq.items.0.question']).toEqual([
      'REQUIRED',
    ]);
    expect(
      (await db.articleDraft.findUniqueOrThrow({ where: { id: draft.id } }))
        .version,
    ).toBe(2);

    // Simulate a payload already persisted by a client/version that did not validate nested keys.
    const malformed = { ...faq, items: [{ ...faq.items[0], extra: 'x' }] };
    const save = await http
      .put(path)
      .set(auth)
      .send({ ...input, version: 2, faq: malformed })
      .expect(400);
    expect(save.body.error.fields['faq.items.0.extra']).toEqual([
      'UNKNOWN_FIELD',
    ]);
    await db.articleDraft.update({
      where: { id: draft.id },
      data: { payload: { ...input, faq: malformed } },
    });
    const rejected = await publish().send({ version: 2 }).expect(400);
    expect(rejected.body.error.fields['faq.items.0.extra']).toEqual([
      'UNKNOWN_FIELD',
    ]);
    const raw = {
      ...faq,
      items: [
        { question: 'Sudah lengkap?', answerHtml: '<h2>Belum layak</h2>' },
      ],
    };
    await http
      .put(path)
      .set(auth)
      .send({ ...input, version: 2, faq: raw })
      .expect(200);
    const unsafe = await publish().send({ version: 3 }).expect(400);
    expect(unsafe.body.error.fields['faq.items.0.answerHtml']).toEqual([
      'UNSUPPORTED_HTML',
    ]);
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(0);

    await http
      .put(path)
      .set(auth)
      .send({ ...input, version: 3, faq: null })
      .expect(200);
    const preserved = await http
      .put(path)
      .set(auth)
      .send({ ...input, version: 4 })
      .expect(200);
    expect(preserved.body.data.payload.faq).toBeNull();
    expect(
      (await publish().send({ version: 5 }).expect(200)).body.data.faq,
    ).toBeNull();
    expect(
      await db.articleDraft.findUnique({ where: { id: draft.id } }),
    ).toBeNull();
  });

  it('snapshots FAQ in revisions and protects both draft and live FAQ on stale saves and publishes', async () => {
    const http = request(app.getHttpServer());
    const live = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, faq })
        .expect(201)
    ).body.data;
    const articlePath = `/cms/articles/${live.id}`;
    const startRevision = async () =>
      (await http.post(`${articlePath}/draft`).set(auth).expect(200)).body.data;
    const readLive = async () =>
      (await http.get(`/articles/${input.slug}`).expect(200)).body.data;
    const revision = await startRevision();
    expect(revision.payload.faq).toEqual(live.faq);
    await http
      .put(articlePath)
      .send({ ...input, faq: null })
      .expect(401);
    await http
      .put(articlePath)
      .set(noPermissionAuth)
      .send({ ...input, faq: null })
      .expect(403);
    await http.get(articlePath).set(otherAuth).expect(200);
    const draftPath = `/cms/article-drafts/${revision.id}`;
    const editedFaq = { subtitle: 'Hasil revisi', items: faq.items };
    await http
      .put(draftPath)
      .set(auth)
      .send({ ...input, version: 1, faq: editedFaq })
      .expect(200);
    const reopened = await http.get(draftPath).set(auth).expect(200);
    expect(reopened.body.data.payload.faq).toEqual(editedFaq);
    const staleVersion = await http
      .put(draftPath)
      .set(auth)
      .send({ ...input, version: 1 })
      .expect(409);
    expect(staleVersion.body.error.code).toBe('ARTICLE_DRAFT_VERSION_CONFLICT');
    expect((await readLive()).faq).toEqual(live.faq);
    const published = await http
      .post(`${draftPath}/publish`)
      .set(auth)
      .send({ version: 2 })
      .expect(200);
    const cleared = { subtitle: editedFaq.subtitle, items: live.faq.items };
    expect((await readLive()).faq).toEqual(cleared);
    expect(
      (await db.article.findUniqueOrThrow({ where: { id: live.id } })).faq,
    ).toEqual(cleared);
    expect(
      await db.articleDraft.findUnique({ where: { id: revision.id } }),
    ).toBeNull();

    const legacy = await startRevision();
    await db.articleDraft.update({
      where: { id: legacy.id },
      data: { payload: { ...input } },
    });
    const legacyResult = await http
      .post(`/cms/article-drafts/${legacy.id}/publish`)
      .set(auth)
      .send({ version: 1 })
      .expect(200);
    expect(legacyResult.body.data.faq).toEqual(published.body.data.faq);

    const stale = await startRevision();
    const stalePath = `/cms/article-drafts/${stale.id}`;
    await http
      .put(stalePath)
      .set(auth)
      .send({ ...input, version: 1, faq: null })
      .expect(200);
    await http
      .put(articlePath)
      .set(auth)
      .send({ ...input, faq })
      .expect(200);
    const conflict = await http
      .post(`${stalePath}/publish`)
      .set(auth)
      .send({ version: 2 })
      .expect(409);
    expect(conflict.body.error.code).toBe('ARTICLE_REVISION_CONFLICT');
    expect((await readLive()).faq).toEqual(live.faq);
    expect(
      (await http.get(stalePath).set(auth).expect(200)).body.data.payload.faq,
    ).toBeNull();
    await http.delete(stalePath).set(auth).expect(204);

    const removal = await startRevision();
    const removalPath = `/cms/article-drafts/${removal.id}`;
    await http
      .put(removalPath)
      .set(auth)
      .send({ ...input, version: 1, faq: null })
      .expect(200);
    await http
      .post(`${removalPath}/publish`)
      .set(auth)
      .send({ version: 2 })
      .expect(200);
    expect((await readLive()).faq).toBeNull();
    expect((await startRevision()).payload.faq).toBeNull();
  });

  it('gates FAQ by publication time for direct and draft scheduling', async () => {
    const http = request(app.getHttpServer());
    const scheduledAt = new Date(Date.now() + 60_000).toISOString();
    const direct = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, faq: { ...faq, description: '\n ' }, scheduledAt })
        .expect(201)
    ).body.data;
    const draft = await createDraft({
      ...input,
      slug: `faq-scheduled-${randomUUID()}`,
      faq: { subtitle: faq.subtitle, items: faq.items },
    });
    const scheduled = (
      await http
        .post(`/cms/article-drafts/${draft.id}/publish`)
        .set(auth)
        .send({ version: 1, scheduledAt })
        .expect(200)
    ).body.data;
    expect(
      await db.articleDraft.findUnique({ where: { id: draft.id } }),
    ).toBeNull();
    for (const article of [direct, scheduled]) {
      expect(article.faq.subtitle).toBe('Seputar pengiriman');
      expect(article.faq).not.toHaveProperty('description');
      await http.get(`/articles/${article.slug}`).expect(404);
    }
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(scheduledAt));
      for (const article of [direct, scheduled]) {
        const detail = await http.get(`/articles/${article.slug}`).expect(200);
        expect(detail.body.data.faq).toEqual(article.faq);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('documents nested nullable FAQ schemas and rejects oversized combined JSON without writes', async () => {
    const http = request(app.getHttpServer());
    const docs = (await http.get('/docs-json').expect(200)).body;
    const schemas = docs.components.schemas;
    const nullSchema = { type: 'object', nullable: true, enum: [null] };
    expect(schemas.PublishNewArticleDto.properties.faq).toMatchObject({
      nullable: true,
      anyOf: [{ $ref: '#/components/schemas/ArticleFaqDto' }, nullSchema],
    });
    expect(schemas.ArticleDetailResponseDto.required).toContain('faq');
    expect(schemas.ArticleDetailResponseDto.properties.faq.anyOf).toEqual([
      { $ref: '#/components/schemas/ArticleFaqResponseDto' },
      nullSchema,
    ]);
    expect(
      schemas.ArticleFaqItemResponseDto.properties.answerHtml.maxLength,
    ).toBeUndefined();
    expect(schemas.ArticleFaqDto.properties.items).toMatchObject({
      minItems: 1,
      maxItems: 20,
    });
    for (const schema of [
      schemas.ArticleFaqDto,
      schemas.ArticleFaqResponseDto,
    ]) {
      expect(schema.required).not.toContain('description');
      expect(schema.properties.description).toMatchObject({
        type: 'string',
        maxLength: 1000,
      });
    }
    expect(schemas.DraftFaqDto.required).toBeUndefined();
    expect(
      schemas.ArticleDraftResponseDto.properties.payload.properties.faq,
    ).toMatchObject({
      nullable: true,
      anyOf: [{ $ref: '#/components/schemas/DraftFaqDto' }, nullSchema],
    });
    expect(schemas.ArticleCardResponseDto.properties.faq).toBeUndefined();
    expect(schemas.ApiErrorDetailDto.properties.fields.example).toBeUndefined();
    const faqError = await http
      .post('/cms/articles')
      .set(auth)
      .send({
        ...input,
        faq: {
          ...faq,
          items: [{ question: 'A?', answerHtml: '<h2>Heading</h2>' }],
        },
      })
      .expect(400);
    expect(
      docs.paths['/cms/articles'].post.responses['400'].content[
        'application/json'
      ].examples.unsupportedFaqHtml.value.error,
    ).toEqual(faqError.body.error);

    // JSON escapes controls to six bytes each; both HTML fields remain within their individual character limits.
    const bodyHtml = `<p>${'\u0001'.repeat(499993)}</p>`;
    const items = Array.from({ length: 20 }, () => ({
      question: 'FAQ?',
      answerHtml: '\u0001'.repeat(10000),
    }));
    const oversized = { ...input, bodyHtml, faq: { ...faq, items } };
    const json = JSON.stringify(oversized);
    expect(Buffer.byteLength(json)).toBeGreaterThan(4 * 1024 * 1024);
    await http
      .post('/cms/articles')
      .set(auth)
      .type('json')
      .send(json)
      .expect(413);
    expect(await db.article.count({ where: { authorId: ownerId } })).toBe(0);
  });

  it('lists registered media across authors, validates filters and pages, and includes new uploads', async () => {
    const server = app.getHttpServer();
    const path = '/cms/articles/assets';
    await request(server).get(path).expect(401);
    await request(server).get(path).set(noPermissionAuth).expect(403);
    const invalid = await request(server)
      .get(path)
      .set(auth)
      .query({ kind: 'PDF', page: 0, limit: 101 })
      .expect(400);
    expect(invalid.body.error.fields).toEqual(
      expect.objectContaining({
        kind: expect.any(Array),
        page: expect.any(Array),
        limit: expect.any(Array),
      }),
    );

    const upload = await request(server)
      .post(path)
      .set(otherAuth)
      .field('kind', 'ARTICLE_BODY')
      .attach('file', image, 'media-gallery.png')
      .expect(201);
    const asset = await db.mediaAsset.findUniqueOrThrow({
      where: { id: upload.body.data.id },
    });
    expect(storage.objects.has(asset.objectKey)).toBe(true);

    // Other E2E files can upload media concurrently. Give these fixtures
    // deterministic sort positions without touching other tests' records.
    await db.mediaAsset.updateMany({
      where: { uploadedById: { in: [ownerId, otherId] } },
      data: { createdAt: new Date('2099-01-01T00:00:00Z') },
    });
    const newest = await db.mediaAsset.update({
      where: { id: asset.id },
      data: { createdAt: new Date('2099-01-02T00:00:00Z') },
    });

    const gallery = await request(server).get(path).set(auth).expect(200);
    expect(gallery.body.data.pagination).toMatchObject({ page: 1, limit: 12 });
    expect(gallery.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: input.coverMediaId,
          kind: 'ARTICLE_COVER',
        }),
        expect.objectContaining({
          id: asset.id,
          kind: 'ARTICLE_BODY',
          url: asset.publicUrl,
          createdAt: newest.createdAt.toISOString(),
        }),
        expect.objectContaining({ kind: 'BANNER_ILLUSTRATION' }),
      ]),
    );
    const first = await request(server)
      .get(path)
      .set(auth)
      .query({ kind: 'ARTICLE_BODY', limit: 1 })
      .expect(200);
    const second = await request(server)
      .get(path)
      .set(auth)
      .query({ kind: 'ARTICLE_BODY', limit: 1, page: 2 })
      .expect(200);
    expect(first.body.data.items).toEqual([
      expect.objectContaining({ id: asset.id }),
    ]);
    expect(second.body.data.items).toEqual([
      expect.objectContaining({ id: bodyMediaId }),
    ]);
    expect(second.body.data.pagination).toMatchObject({ page: 2, limit: 1 });
    expect(first.body.data.pagination.total).toBeGreaterThanOrEqual(2);
    expect(first.body.data.items[0]).not.toHaveProperty('objectKey');
    expect(first.body.data.items[0]).not.toHaveProperty('uploadedById');
  });

  it('renames, archives and restores gallery media without breaking draft or live references', async () => {
    const server = app.getHttpServer();
    const path = '/cms/articles/assets';
    const upload = await request(server)
      .post(path)
      .set(auth)
      .field('kind', 'ARTICLE_COVER')
      .attach('file', image, 'cover.png')
      .expect(201);
    const id = upload.body.data.id as string;
    const original = await db.mediaAsset.findUniqueOrThrow({ where: { id } });
    input.coverMediaId = id;
    const articleId = await createArticle();
    const draft = await createDraft();
    const assetPath = `${path}/${id}`;

    await request(server).patch(assetPath).send({ archived: true }).expect(401);
    await request(server)
      .patch(assetPath)
      .set(noPermissionAuth)
      .send({ archived: true })
      .expect(403);
    await request(server)
      .patch(assetPath)
      .set(auth)
      .send({ displayName: null, archived: 'true' })
      .expect(400);
    await request(server)
      .patch(assetPath)
      .set(auth)
      .send({ displayName: 'x'.repeat(121) })
      .expect(400);
    await request(server).patch(assetPath).set(auth).send({}).expect(400);
    await request(server)
      .patch(`${path}/${randomUUID()}`)
      .set(auth)
      .send({ archived: true })
      .expect(404);

    const renamed = await request(server)
      .patch(assetPath)
      .set(auth)
      .send({ displayName: '  Foto armada  ' })
      .expect(200);
    expect(renamed.body.data).toMatchObject({
      id,
      url: original.publicUrl,
      displayName: 'Foto armada',
      archivedAt: null,
    });
    const archived = await request(server)
      .patch(assetPath)
      .set(auth)
      .send({ archived: true })
      .expect(200);
    expect(archived.body.data.archivedAt).toEqual(expect.any(String));
    const active = await request(server)
      .get(path)
      .set(auth)
      .query({ kind: 'ARTICLE_COVER', limit: 100 })
      .expect(200);
    expect(active.body.data.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id })]),
    );
    const archive = await request(server)
      .get(path)
      .set(auth)
      .query({ status: 'ARCHIVED', kind: 'ARTICLE_COVER' })
      .expect(200);
    expect(archive.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id, url: original.publicUrl }),
      ]),
    );
    expect(storage.objects.has(original.objectKey)).toBe(true);
    expect(
      (await db.article.findUniqueOrThrow({ where: { id: articleId } }))
        .coverMediaId,
    ).toBe(id);
    const draftResponse = await request(server)
      .get(`/cms/article-drafts/${draft.id}`)
      .set(auth)
      .expect(200);
    expect(draftResponse.body.data.payload.cover).toMatchObject({
      id,
      url: original.publicUrl,
    });

    const restored = await request(server)
      .patch(assetPath)
      .set(auth)
      .send({ archived: false })
      .expect(200);
    expect(restored.body.data).toMatchObject({
      id,
      archivedAt: null,
      displayName: 'Foto armada',
    });
    const cleared = await request(server)
      .patch(assetPath)
      .set(auth)
      .send({ displayName: '' })
      .expect(200);
    expect(cleared.body.data.displayName).toBeNull();
  });

  it('only permanently deletes unreferenced media and keeps the row when storage rejects deletion', async () => {
    const server = app.getHttpServer();
    const path = '/cms/articles/assets';
    const upload = await request(server)
      .post(path)
      .set(auth)
      .field('kind', 'ARTICLE_BODY')
      .attach('file', image, 'delete.png')
      .expect(201);
    const id = upload.body.data.id as string;
    const asset = await db.mediaAsset.findUniqueOrThrow({ where: { id } });
    const assetPath = `${path}/${id}`;
    await request(server).delete(assetPath).expect(401);
    await request(server).delete(assetPath).set(noPermissionAuth).expect(403);
    await request(server).delete(`${path}/invalid`).set(auth).expect(400);

    const bodyHtml = `<p>Body</p><img data-media-id="${id}" alt="Test image">`;
    const draft = await createDraft({ bodyHtml });
    const draftConflict = await request(server)
      .delete(assetPath)
      .set(auth)
      .expect(409);
    expect(draftConflict.body.error.code).toBe('MEDIA_IN_USE');
    await request(server)
      .delete(`/cms/article-drafts/${draft.id}`)
      .set(auth)
      .expect(204);

    const scheduled = await request(server)
      .post('/cms/articles')
      .set(auth)
      .send({
        ...input,
        bodyHtml,
        scheduledAt: new Date(Date.now() + 60_000).toISOString(),
      })
      .expect(201);
    const banner = await db.articleBanner.findUniqueOrThrow({
      where: { id: input.bannerId },
    });
    for (const usedId of [id, input.coverMediaId, banner.imageMediaId]) {
      const conflict = await request(server)
        .delete(`${path}/${usedId}`)
        .set(auth)
        .expect(409);
      expect(conflict.body.error.code).toBe('MEDIA_IN_USE');
    }
    expect(storage.objects.has(asset.objectKey)).toBe(true);
    await request(server)
      .delete(`/cms/articles/${scheduled.body.data.id}`)
      .set(auth)
      .expect(204);

    storage.rejectedDeletes.add(asset.objectKey);
    await request(server).delete(assetPath).set(auth).expect(503);
    expect(await db.mediaAsset.findUnique({ where: { id } })).not.toBeNull();
    expect(storage.objects.has(asset.objectKey)).toBe(true);
    storage.rejectedDeletes.delete(asset.objectKey);

    await request(server)
      .patch(assetPath)
      .set(auth)
      .send({ archived: true })
      .expect(200);
    await request(server).delete(assetPath).set(auth).expect(204);
    expect(await db.mediaAsset.findUnique({ where: { id } })).toBeNull();
    expect(storage.objects.has(asset.objectKey)).toBe(false);
    await request(server).delete(assetPath).set(auth).expect(404);
  });

  it('shares incomplete drafts across the CMS team while retaining version locking and access checks', async () => {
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
        .set(noPermissionAuth)
        .send({ version: 2 })
        .expect(403);
    }
    await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(otherAuth)
      .send({ version: 2 })
      .expect(400);
    const shared = await request(app.getHttpServer())
      .get(`/cms/article-drafts/${draft.id}`)
      .set(otherAuth)
      .expect(200);
    expect(shared.body.data.authorId).toBe(ownerId);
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
      .set(otherAuth)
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
        expect(other.body.data.items).toEqual(cms.body.data.items);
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

  it('reads a scheduled article privately and saves content with or without a new schedule', async () => {
    const server = app.getHttpServer();
    const original = new Date(Date.now() + 60_000).toISOString();
    const {
      body: { data: created },
    } = await request(server)
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, bodyHtml: ordinaryBody, scheduledAt: original })
      .expect(201);
    const path = `/cms/articles/${created.id}`;
    const publicPath = `/articles/${input.slug}`;
    const detail = await request(server)
      .get(path)
      .set(auth)
      .expect('Cache-Control', /no-store/)
      .expect(200);
    expect(detail.body.data).toMatchObject({
      ...created,
      status: 'SCHEDULED',
      bodyHtml: ordinaryBody,
      updatedAt: expect.any(String),
    });
    expect(detail.body.data).toHaveProperty('faq', null);
    await request(server).get(path).set(otherAuth).expect(200);
    await request(server).get(path).set(noPermissionAuth).expect(403);
    await request(server).get(path).expect(401);
    await request(server).get('/cms/articles/invalid-id').set(auth).expect(400);
    await request(server).get(publicPath).expect(404);

    const contentOnly = { ...input, title: 'Content only' };
    const unchanged = await request(server)
      .put(path)
      .set(auth)
      .send(contentOnly)
      .expect(200);
    expect(unchanged.body.data.publishedAt).toBe(original);
    const finalTime = new Date(Date.now() + 120_000).toISOString();
    const wibTime = new Date(Date.parse(finalTime) + 7 * 3_600_000)
      .toISOString()
      .replace('Z', '+07:00');
    const updated = {
      ...input,
      title: 'Content and schedule',
      bodyHtml: qualifiedBody,
      scheduledAt: wibTime,
    };
    await request(server)
      .put(path)
      .set(noPermissionAuth)
      .send(updated)
      .expect(403);
    const saved = await request(server)
      .put(path)
      .set(otherAuth)
      .send(updated)
      .expect(200);
    expect(saved.body.data.author.id).toBe(ownerId);
    expect(saved.body.data).toMatchObject({
      title: updated.title,
      publishedAt: finalTime,
    });
    const reopened = await request(server).get(path).set(auth).expect(200);
    expect(reopened.body.data.bodyHtml).toBe(qualifiedBody);
    try {
      vi.setSystemTime(new Date(original));
      await request(server).get(publicPath).expect(404);
      const cms = await request(server)
        .get('/cms/articles')
        .set(auth)
        .expect(200);
      expect(cms.body.data.items).toMatchObject([
        {
          id: created.id,
          title: updated.title,
          publishedAt: finalTime,
          status: 'SCHEDULED',
        },
      ]);
      expect(cms.body.data.stats).toMatchObject({ published: 0, scheduled: 1 });
      vi.setSystemTime(new Date(finalTime));
      const visible = await request(server).get(publicPath).expect(200);
      expect(visible.body.data).toMatchObject({
        title: updated.title,
        bodyHtml: updated.bodyHtml,
        publishedAt: finalTime,
      });
      const ownerView = await request(server).get(path).set(auth).expect(200);
      expect(ownerView.body.data).toMatchObject({
        status: 'PUBLISHED',
        bodyHtml: updated.bodyHtml,
      });
      const rejected = await request(server)
        .put(path)
        .set(auth)
        .send({ ...input, scheduledAt: '2100-01-01T00:00:00Z' })
        .expect(409);
      expect(rejected.body.error.code).toBe('ARTICLE_ALREADY_PUBLISHED');
      const stillVisible = await request(server).get(publicPath).expect(200);
      expect(stillVisible.body.data).toEqual(visible.body.data);
      const liveEdit = await request(server)
        .put(path)
        .set(auth)
        .send(contentOnly)
        .expect(200);
      expect(liveEdit.body.data).toMatchObject({
        title: contentOnly.title,
        publishedAt: finalTime,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects invalid reschedules and immutable slugs without changing the article', async () => {
    const server = app.getHttpServer();
    const scheduledAt = new Date(Date.now() + 60_000).toISOString();
    const created = await request(server)
      .post('/cms/articles')
      .set(auth)
      .send({ ...input, scheduledAt })
      .expect(201);
    const path = `/cms/articles/${created.body.data.id}`;
    const before = await request(server).get(path).set(auth).expect(200);
    for (const [when, code] of [
      ['2000-01-01T00:00:00Z', 'MUST_BE_FUTURE'],
      ['2099-11-04T09:30:00', 'INVALID_FORMAT'],
      ['2099-02-30T09:30:00Z', 'INVALID_VALUE'],
      [null, 'REQUIRED'],
    ] as const) {
      const result = await request(server)
        .put(path)
        .set(auth)
        .send({ ...input, title: 'Must not save', scheduledAt: when })
        .expect(400);
      expect(result.body.error.code).toBe('VALIDATION_ERROR');
      expect(result.body.error.fields.scheduledAt).toContain(code);
    }
    const conflict = await request(server)
      .put(path)
      .set(auth)
      .send({ ...input, slug: `${input.slug}-changed`, scheduledAt })
      .expect(409);
    expect(conflict.body.error.code).toBe('ARTICLE_SLUG_IMMUTABLE');
    const after = await request(server).get(path).set(auth).expect(200);
    expect(after.body.data).toEqual(before.body.data);
  });

  it.each(['publication deadline', 'revision change'])(
    'rechecks a reschedule after preparing content: %s',
    async (race) => {
      const server = app.getHttpServer();
      const deadline = new Date(Date.now() + 60_000).toISOString();
      const result = await request(server)
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, scheduledAt: deadline })
        .expect(201);
      const id = result.body.data.id as string;
      const path = `/cms/articles/${id}`;
      const before = await request(server).get(path).set(auth).expect(200);
      const body = app.get(ArticleBodyService);
      const sanitize = body.sanitize.bind(body);
      const step = vi
        .spyOn(body, 'sanitize')
        .mockImplementationOnce(async (...args) => {
          const html = await sanitize(...args);
          if (race === 'publication deadline')
            vi.setSystemTime(new Date(deadline));
          else
            await db.article.update({
              where: { id },
              data: { title: 'Concurrent edit', revision: { increment: 1 } },
            });
          return html;
        });
      try {
        const rejected = await request(server)
          .put(path)
          .set(auth)
          .send({
            ...input,
            title: 'Rejected edit',
            scheduledAt: '2099-01-01T09:30:00+07:00',
          })
          .expect(409);
        expect(rejected.body.error.code).toBe(
          race === 'publication deadline'
            ? 'ARTICLE_ALREADY_PUBLISHED'
            : 'ARTICLE_REVISION_CONFLICT',
        );
        const after = await request(server).get(path).set(auth).expect(200);
        expect(after.body.data).toMatchObject({
          title:
            race === 'publication deadline'
              ? before.body.data.title
              : 'Concurrent edit',
          bodyHtml: before.body.data.bodyHtml,
          publishedAt: deadline,
        });
      } finally {
        step.mockRestore();
        vi.useRealTimers();
      }
    },
  );

  it('schedules new drafts atomically but does not reschedule live articles or revision drafts', async () => {
    const server = app.getHttpServer();
    const scheduledAt = '2099-11-04T09:30:00+07:00';
    const draft = await createDraft({ ...input, bodyHtml: nofollowBody });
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
    const scheduled = await request(server)
      .get(`/cms/articles/${result.body.data.id}`)
      .set(auth)
      .expect(200);
    expect(scheduled.body.data).toMatchObject({
      status: 'SCHEDULED',
      bodyHtml: nofollowBody,
    });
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
    const rejectedLive = await request(server)
      .put(`/cms/articles/${liveId}`)
      .set(auth)
      .send({ ...input, slug: live.body.data.slug, scheduledAt })
      .expect(409);
    expect(rejectedLive.body.error.code).toBe('ARTICLE_ALREADY_PUBLISHED');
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
    const saved = await request(app.getHttpServer())
      .put(`/cms/article-drafts/${draft.id}`)
      .set(auth)
      .send({ ...input, bodyHtml: ordinaryBody, version: draft.version })
      .expect(200);
    await request(app.getHttpServer())
      .put(`/cms/articles/${id}`)
      .set(auth)
      .send({
        ...input,
        title: 'New live article',
        bodyHtml: nofollowBody,
      })
      .expect(200);
    const conflict = await request(app.getHttpServer())
      .post(`/cms/article-drafts/${draft.id}/publish`)
      .set(auth)
      .send({ version: saved.body.data.version })
      .expect(409);
    expect(conflict.body.error.code).toBe('ARTICLE_REVISION_CONFLICT');
    expect(
      await db.articleDraft.findUnique({ where: { id: draft.id } }),
    ).toMatchObject({ payload: { bodyHtml: ordinaryBody } });
    expect(await db.article.findUnique({ where: { id } })).toMatchObject({
      title: 'New live article',
      bodyHtml: nofollowBody,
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
      data: { authorId: otherId, title: 'Shared colleague draft', payload: {} },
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
    expect(beyond.body.data.pagination).toMatchObject({ page: 20, total: 4 });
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
      schemas.UpdateArticleDto,
    ]) {
      expect(dto.properties.scheduledAt.format).toBe('date-time');
      expect(dto.required).not.toContain('scheduledAt');
    }
    expect(schemas.CmsArticleDetailResponseDto.properties.status.enum).toEqual([
      'PUBLISHED',
      'SCHEDULED',
    ]);
    expect(
      response.body.paths['/cms/articles/{id}'].get.responses['404'],
    ).toBeDefined();
  });
});
