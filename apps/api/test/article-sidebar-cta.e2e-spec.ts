import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { SpacesStorage } from '../src/media/spaces-storage.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

const key = 'ARTICLE_SIDEBAR_CTA';
const where = { key };
const cmsPath = '/cms/article-sidebar-cta';
const publicPath = '/article-sidebar-cta';
const file = { filename: 'sidebar.png', contentType: 'image/png' };
const initial = {
  imageMediaId: null,
  imageAlt: null,
  linkUrl: null,
  openInNewTab: false,
  version: 0,
  updatedById: null,
};

describe('global article sidebar CTA', () => {
  const objects = new Map<string, Buffer>();
  const storage = new SpacesStorage();
  const put = vi
    .spyOn(storage, 'put')
    .mockImplementation(async (name, bytes) => {
      objects.set(name, bytes);
    });
  const remove = vi
    .spyOn(storage, 'remove')
    .mockImplementation(async (name) => {
      objects.delete(name);
    });
  const userIds: string[] = [];
  let app: INestApplication<App>;
  let db: PrismaService;
  let png: Buffer;
  let cmsToken: string;
  let staffToken: string;
  let editorId: string;

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? 'http://invalid');
    if (url.hostname !== '127.0.0.1' || !url.pathname.endsWith('_test')) {
      throw new Error(
        'Sidebar CTA tests require a disposable loopback *_test PostgreSQL database',
      );
    }
    vi.stubEnv('SPACES_ARTICLE_PREFIX', 'articles/sidebar-test');
    vi.stubEnv('SPACES_CDN_BASE_URL', 'https://cdn.example.test/');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SpacesStorage)
      .useValue(storage)
      .compile();
    app = module.createNestApplication();
    await configureLogging(app);
    setupApiDocs(app);
    await app.init();
    db = app.get(PrismaService);
    expect(await db.articleSidebarCtaSettings.findMany()).toEqual([
      { ...initial, key, updatedAt: expect.any(Date) },
    ]);
    const password = 'synthetic-sidebar-password';
    const passwordHash = await hashPassword(password);
    for (const cms of [true, false]) {
      const email = `sidebar-${randomUUID()}@example.test`;
      const user = await db.user.create({
        data: {
          email,
          firstName: 'Sidebar Fixture',
          role: 'STAFF',
          passwordHash,
          permissionGrants: cms
            ? { create: { permission: 'CMS_ACCESS' } }
            : undefined,
        },
      });
      userIds.push(user.id);
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password })
        .expect(200);
      if (cms) {
        editorId = user.id;
        cmsToken = login.body.data.accessToken;
      } else staffToken = login.body.data.accessToken;
    }
    png = await sharp({
      create: { width: 16, height: 24, channels: 3, background: '#de2345' },
    })
      .png()
      .toBuffer();
  });

  async function resetSetting() {
    await db.articleSidebarCtaSettings.update({ where, data: initial });
    await db.mediaAsset.deleteMany({ where: { uploadedById: editorId } });
  }

  afterEach(async () => {
    if (db && editorId) await resetSetting();
    objects.clear();
    put.mockClear();
    remove.mockClear();
  });

  afterAll(async () => {
    try {
      if (db) {
        await db.refreshSession.deleteMany({
          where: { userId: { in: userIds } },
        });
        await db.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      await app?.close();
      vi.unstubAllEnvs();
    }
  });

  const http = () => request(app.getHttpServer());
  const cms = (path = cmsPath) =>
    http().get(path).auth(cmsToken, { type: 'bearer' });
  const submit = () => http().put(cmsPath).auth(cmsToken, { type: 'bearer' });
  const form = (version: number, alt = 'Ilustrasi sidebar') =>
    submit().field('version', String(version)).field('imageAlt', alt);
  const upload = (version: number, alt?: string) =>
    form(version, alt).attach('image', png, file);

  it('seeds exactly one empty singleton and enforces DB constraints and CMS permissions', async () => {
    await http()
      .get(publicPath)
      .expect('Cache-Control', 'no-store')
      .expect(200)
      .expect(({ body }) => expect(body.data).toBeNull());
    await cms()
      .expect('Cache-Control', 'no-store')
      .expect(200)
      .expect(({ body }) => {
        expect(body.data).toEqual({
          key,
          version: 0,
          image: null,
          imageAlt: null,
          linkUrl: null,
          openInNewTab: false,
          updatedById: null,
          updatedAt: expect.any(String),
        });
      });
    for (const method of ['get', 'put'] as const) {
      await http()[method](cmsPath).expect(401);
      await http()
        [method](cmsPath)
        .auth(staffToken, { type: 'bearer' })
        .expect(403);
    }
    await cms(`${cmsPath}/another`).expect(404);
    await expect(
      db.articleSidebarCtaSettings.create({ data: { key: 'ANOTHER' } }),
    ).rejects.toThrow('ArticleSidebarCtaSettings_key_check');
    await expect(
      db.articleSidebarCtaSettings.create({ data: where }),
    ).rejects.toMatchObject({ code: 'P2002' });
    for (const [data, constraint] of [
      [{ version: -1 }, 'version'],
      [{ imageAlt: 'orphan' }, 'image'],
      [{ openInNewTab: true }, 'link'],
    ] as const) {
      await expect(
        db.articleSidebarCtaSettings.update({ where, data }),
      ).rejects.toThrow(`ArticleSidebarCtaSettings_${constraint}_check`);
    }
    await form(0)
      .field('key', 'ANOTHER')
      .expect(400)
      .expect(({ body }) => {
        expect(body.error.fields.key).toEqual(['UNKNOWN_FIELD']);
      });
    const docs = await http().get('/docs-json').expect(200);
    expect(
      docs.body.paths[publicPath].get.responses['200'].content[
        'application/json'
      ].schema.properties.data.anyOf[1].enum,
    ).toEqual([null]);
    expect(
      docs.body.paths[cmsPath].put.requestBody.content['multipart/form-data']
        .schema.required,
    ).toEqual(['version', 'imageAlt']);
  });

  it('uses the editor identity and retains or clears fields on the next global read', async () => {
    await form(0)
      .expect(400)
      .expect(({ body }) =>
        expect(body.error.fields.image).toEqual(['REQUIRED']),
      );
    const created = (
      await upload(0, '  Ilustrasi sidebar  ')
        .expect('Cache-Control', 'no-store')
        .expect(200)
    ).body.data;
    expect(created).toMatchObject({
      key,
      version: 1,
      updatedById: editorId,
      imageAlt: 'Ilustrasi sidebar',
      linkUrl: null,
      openInNewTab: false,
      image: {
        kind: 'BANNER_ILLUSTRATION',
        mimeType: 'image/png',
        width: 16,
        height: 24,
      },
    });
    expect(created.image.url).toMatch(
      /^https:\/\/cdn\.example\.test\/articles\/sidebar-test\/banners\/[\da-f-]+\.png$/,
    );
    expect(put).toHaveBeenCalledTimes(1);
    const whatsapp = 'https://wa.me/6212345?text=Halo%20ETH#start';
    const setLink = (
      await form(1, 'Alt baru')
        .field('linkUrl', ` ${whatsapp} `)
        .field('openInNewTab', 'true')
        .expect(200)
    ).body.data;
    expect(setLink).toMatchObject({
      version: 2,
      image: created.image,
      imageAlt: 'Alt baru',
      linkUrl: whatsapp,
      openInNewTab: true,
    });
    expect(new Date(setLink.updatedAt).getTime()).toBeGreaterThan(
      new Date(created.updatedAt).getTime(),
    );
    const preserved = (await form(2, 'Alt saja').expect(200)).body.data;
    expect(preserved).toMatchObject({
      version: 3,
      image: created.image,
      linkUrl: whatsapp,
      openInNewTab: true,
    });
    const internal = (
      await form(3).field('linkUrl', '/layanan?q=a%20b#cta').expect(200)
    ).body.data;
    expect(internal).toMatchObject({
      version: 4,
      linkUrl: '/layanan?q=a%20b#cta',
      openInNewTab: true,
    });
    const sameTab = (await form(4).field('openInNewTab', 'false').expect(200))
      .body.data;
    expect(sameTab).toMatchObject({
      version: 5,
      linkUrl: internal.linkUrl,
      openInNewTab: false,
    });
    await form(5).field('openInNewTab', 'true').expect(200);
    await form(6)
      .field('linkUrl', '   ')
      .field('openInNewTab', 'true')
      .expect(400)
      .expect(({ body }) =>
        expect(body.error.fields.openInNewTab).toEqual(['LINK_REQUIRED']),
      );
    const cleared = (await form(6).field('linkUrl', '   ').expect(200)).body
      .data;
    expect(cleared).toMatchObject({
      version: 7,
      linkUrl: null,
      openInNewTab: false,
      image: created.image,
    });
    const publicResult = (
      await http()
        .get(publicPath)
        .expect('Cache-Control', 'no-store')
        .expect(200)
    ).body.data;
    expect(publicResult).toEqual({
      key,
      image: created.image,
      imageAlt: cleared.imageAlt,
      linkUrl: null,
      openInNewTab: false,
      updatedAt: cleared.updatedAt,
    });
    expect(Object.keys(publicResult.image).sort()).toEqual([
      'height',
      'id',
      'kind',
      'mimeType',
      'sizeBytes',
      'url',
      'width',
    ]);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid multipart data before touching storage', async () => {
    const unsupported = await submit()
      .send({ version: 0, imageAlt: 'JSON' })
      .expect(415);
    const docs = (await http().get('/docs-json').expect(200)).body;
    const { responses } = docs.paths['/cms/article-sidebar-cta'].put;
    expect(
      responses['415'].content['application/json'].examples.multipartRequired
        .value.error,
    ).toEqual(unsupported.body.error);
    for (const url of [
      '//example.test',
      'https:///example.test',
      'https://',
      'javascript:alert(1)',
      'data:text/html,x',
      '/a\\b',
      'https://example.test/one two',
      '/a\tb',
      '/a\u0001',
      'http://[bad]',
      '/<broken>',
      '/broken%ZZ',
      'https://example.test:99999',
      '/'.repeat(2049),
    ]) {
      await upload(0)
        .field('linkUrl', url)
        .expect(400)
        .expect(({ body }) =>
          expect(body.error.fields).toHaveProperty('linkUrl'),
        );
    }
    for (const value of [
      '-1',
      '1.5',
      '1e0',
      '0x0',
      ' 0 ',
      '0\n',
      '2147483648',
      '',
    ]) {
      await submit()
        .field('version', value)
        .field('imageAlt', 'Alt')
        .expect(400);
    }
    for (const value of ['TRUE', '1', ' false ', ''])
      await upload(0).field('openInNewTab', value).expect(400);
    await upload(0).field('openInNewTab', 'true').expect(400);
    await submit().field('imageAlt', 'Alt').expect(400);
    for (const alt of ['  ', 'x'.repeat(301)]) await upload(0, alt).expect(400);
    await form(0).field('version', '0').expect(400);
    await form(0).field('imageAlt', 'again').expect(400);
    await form(0).field('linkUrl', '/one').field('linkUrl', '/two').expect(400);
    await form(0)
      .field('openInNewTab', 'true')
      .field('openInNewTab', 'false')
      .expect(400);
    await form(0).field('target', '_blank').expect(400);
    await form(0).field('constructor', 'unexpected').expect(400);
    await form(0).field('updatedById', editorId).expect(400);
    await upload(0).attach('image', png, file).expect(400);
    await form(0).attach('other', png, file).expect(400);
    await form(0)
      .attach('image', Buffer.from('not an image'), file)
      .expect(400);
    await form(0).attach('image', png.subarray(0, 40), file).expect(400);
    await form(0)
      .attach('image', png, {
        filename: 'wrong.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);
    const oversized = await form(0).attach(
      'image',
      Buffer.alloc(5 * 1024 * 1024 + 1, 0x61),
      file,
    );
    expect(oversized.body.error).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      fields: { image: ['MAX_SIZE'] },
    });
    expect(oversized.status).toBe(413);
    expect(
      responses['413'].content['application/json'].examples.fileTooLarge.value
        .error,
    ).toEqual(oversized.body.error);
    expect(put).not.toHaveBeenCalled();
    expect(
      await db.articleSidebarCtaSettings.findUniqueOrThrow({ where }),
    ).toMatchObject(initial);
  });

  it('distinguishes a missing singleton from the unconfigured row without recreating it', async () => {
    const saved = await db.articleSidebarCtaSettings.delete({ where });
    try {
      await http()
        .get(publicPath)
        .expect(500)
        .expect(({ body }) => expect(body).not.toHaveProperty('data'));
      await cms().expect(500);
      await upload(0).expect(500);
      expect(await db.articleSidebarCtaSettings.count()).toBe(0);
      expect(put).not.toHaveBeenCalled();
    } finally {
      await db.articleSidebarCtaSettings.create({ data: saved });
    }
  });

  it('rolls back failed writes and only cleans unreferenced old media after commit', async () => {
    const old = (await upload(0).expect(200)).body.data;
    const oldAsset = await db.mediaAsset.findUniqueOrThrow({
      where: { id: old.image.id },
    });
    const oldObject = oldAsset.objectKey;
    await http()
      .delete(`/cms/articles/assets/${old.image.id}`)
      .auth(cmsToken, { type: 'bearer' })
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('MEDIA_IN_USE'));
    expect(remove).not.toHaveBeenCalled();

    put.mockRejectedValueOnce(new Error('Fixture upload failure'));
    await upload(1).expect(500);
    expect((await cms().expect(200)).body.data).toEqual(old);
    expect([...objects.keys()]).toEqual([oldObject]);

    // Force a real PostgreSQL failure after the new media row is inserted.
    await db.$executeRaw`ALTER TABLE "ArticleSidebarCtaSettings" ADD CONSTRAINT "fixture_reject_sidebar_alt" CHECK ("imageAlt" <> 'fail-write')`;
    try {
      await upload(1, 'fail-write').expect(500);
      expect((await cms().expect(200)).body.data).toEqual(old);
      expect([...objects.keys()]).toEqual([oldObject]);
      expect(
        await db.mediaAsset.count({ where: { uploadedById: editorId } }),
      ).toBe(1);
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).not.toHaveBeenCalledWith(oldObject);
    } finally {
      await db.$executeRaw`ALTER TABLE "ArticleSidebarCtaSettings" DROP CONSTRAINT "fixture_reject_sidebar_alt"`;
    }

    remove.mockImplementationOnce(async (key) => {
      expect(key).toBe(oldObject);
      expect(
        (await db.articleSidebarCtaSettings.findUniqueOrThrow({ where }))
          .imageMediaId,
      ).not.toBe(old.image.id);
      throw new Error('Fixture postcommit removal failure');
    });
    const next = (await upload(1, 'Pengganti').expect(200)).body.data;
    expect(next.version).toBe(2);
    expect(next.image.url).not.toBe(old.image.url);
    expect((await cms().expect(200)).body.data).toEqual(next);
    expect(
      await db.mediaAsset.findUnique({ where: { id: old.image.id } }),
    ).toBeNull();
    expect(objects.has(oldObject)).toBe(true); // Failed cleanup leaves an orphan, not a broken active reference.
    const active = await db.mediaAsset.findUniqueOrThrow({
      where: { id: next.image.id },
    });
    expect(objects.has(active.objectKey)).toBe(true);
    expect(remove).not.toHaveBeenCalledWith(active.objectKey);
  });

  it('allows exactly one concurrent write per version and discards only the losing upload', async () => {
    let arrivals = 0;
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const gatedUpload = async (name: string, bytes: Buffer) => {
      objects.set(name, bytes);
      if (++arrivals === 2) release();
      await gate;
    };
    put.mockImplementationOnce(gatedUpload).mockImplementationOnce(gatedUpload);
    const results = await Promise.all([
      upload(0, 'First'),
      upload(0, 'Second'),
    ]);
    expect(
      results.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    expect(
      results.find((response) => response.status === 409)?.body.error.code,
    ).toBe('ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT');
    const winner = results.find((response) => response.status === 200)?.body
      .data;
    expect((await cms().expect(200)).body.data).toEqual(winner);
    const active = await db.mediaAsset.findUniqueOrThrow({
      where: { id: winner.image.id },
    });
    expect([...objects.keys()]).toEqual([active.objectKey]);
    expect(put).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalledWith(active.objectKey);
    await upload(0).expect(409);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('does not rewrite articles or drafts, and keeps the replaced asset if used elsewhere', async () => {
    const saved = (await upload(0).expect(200)).body.data;
    const id = saved.image.id as string;
    const slug = `sidebar-fixture-${randomUUID()}`;
    const authorId = userIds[1];
    await db.authorProfile.create({
      data: {
        userId: authorId,
        slug,
        jobTitle: 'Writer',
        bio: 'Fixture author',
        linkedinUrl: '',
      },
    });
    const category = await db.articleCategory.create({
      data: { name: slug, normalizedName: slug, slug },
    });
    const banner = await db.articleBanner.create({
      data: {
        title: 'Body CTA',
        description: 'Separate from sidebar',
        imageMediaId: id,
        createdById: authorId,
      },
    });
    try {
      const assets = {
        coverMediaId: id,
        categoryId: category.id,
        bannerId: banner.id,
      };
      const articles = await Promise.all(
        [0, 1].map((n) =>
          db.article.create({
            data: {
              ...assets,
              slug: `${slug}-${n}`,
              authorId,
              title: 'Fixture article',
              metaDescription: 'Two articles',
              bodyHtml: '<p>Body.</p>',
              coverImageAlt: 'Cover',
              keyPoints: [],
            },
          }),
        ),
      );
      const draft = await db.articleDraft.create({
        data: {
          authorId,
          articleId: articles[0].id,
          baseArticleRevision: articles[0].revision,
          payload: { coverMediaId: id, bodyHtml: '<p>Draft.</p>' },
        },
      });
      const readBoth = () =>
        Promise.all(
          articles.map(
            async (article) =>
              (await http().get(`/articles/${article.slug}`).expect(200)).body
                .data,
          ),
        );
      const originals = await readBoth();
      expect(originals[0]).not.toHaveProperty('sidebarCta');
      const updated = (await upload(1).field('linkUrl', '/contact').expect(200))
        .body.data;
      expect(updated.image.id).not.toBe(id);
      expect(
        (await http().get(publicPath).expect(200)).body.data.image,
      ).toEqual(updated.image);
      expect(await db.articleSidebarCtaSettings.count()).toBe(1);
      expect(await readBoth()).toEqual(originals);
      expect(
        await db.article.findMany({
          where: { authorId },
          orderBy: { slug: 'asc' },
        }),
      ).toEqual(articles);
      expect(
        await db.articleDraft.findUnique({ where: { id: draft.id } }),
      ).toEqual(draft);
      expect(await db.mediaAsset.findUnique({ where: { id } })).not.toBeNull();
      expect(remove).not.toHaveBeenCalled();
    } finally {
      await db.article.deleteMany({ where: { authorId } });
      await db.articleBanner.delete({ where: { id: banner.id } });
      await db.articleCategory.delete({ where: { id: category.id } });
    }
  });
});
