import { readFile, writeFile } from 'node:fs/promises';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { ArticleObjectStorage } from '../../src/articles/article-object-storage.js';
import { GoogleTokenVerifier } from '../../src/auth/google-token-verifier.js';
import { hashPassword } from '../../src/auth/password.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { configureLogging } from '../../src/logging/configure-logging.js';
import { RmbRateProvider } from '../../src/rmb-rate/rmb-rate-provider.js';

const email = 'sidebar-compat@example.test';
const password = 'synthetic-sidebar-compat-password';
const slug = 'sidebar-migration-compatibility';
const key = 'ARTICLE_SIDEBAR_CTA';
const cmsPath = '/cms/article-sidebar-cta';
const publicPath = '/article-sidebar-cta';

type Receipt = {
  input: Record<string, unknown>;
  article: Record<string, unknown>;
  sidebar?: {
    image: { id: string };
    imageAlt: string;
    linkUrl: string;
    version: number;
    updatedById: string;
    updatedAt: string;
  };
};

it('upgrades old article data and preserves the singleton/media across baseline reads and writes', async () => {
  const {
    COMPAT_PHASE: phase,
    COMPAT_DB_ID: identity,
    COMPAT_RECEIPT: receipt,
    DATABASE_URL: url,
  } = process.env;
  if (
    !['baseline-write', 'candidate-write', 'baseline-return'].includes(
      phase ?? '',
    ) ||
    !identity ||
    !/^\d+:\d+$/.test(identity) ||
    !receipt ||
    !url ||
    !/^postgresql:\/\/compat_fixture:[a-f0-9-]+@127\.0\.0\.1:[1-9]\d*\/migration_compat_test$/.test(
      url,
    )
  )
    throw new Error(
      'Start the sidebar CTA scenario on a verified migration fixture',
    );

  const unexpected = vi.fn(() => {
    throw new Error('Unexpected external integration call');
  });
  const put = vi.fn(async () => {});
  const remove = vi.fn(async () => {});
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ArticleObjectStorage)
    .useValue({
      put,
      remove,
      objectKey: (dir: string, file: string) =>
        `articles/compat-sidebar/${dir}/${file}`,
      publicUrl: (name: string) => `https://cdn.example.test/${name}`,
    })
    .overrideProvider(GoogleTokenVerifier)
    .useValue({ verify: unexpected })
    .overrideProvider(RmbRateProvider)
    .useValue({ fetchRate: unexpected })
    .compile();
  const app = module.createNestApplication();
  try {
    await configureLogging(app);
    await app.listen(0, '127.0.0.1');
    const db = app.get(PrismaService);
    const [actual] = await db.$queryRaw<{ identity: string }[]>`
      SELECT system_identifier::text || ':' || oid::text AS identity
      FROM pg_control_system(), pg_database WHERE datname = current_database()
    `;
    expect(actual.identity).toBe(identity);
    const snapshotArticle = async () =>
      JSON.parse(
        JSON.stringify(
          await db.article.findUniqueOrThrow({
            where: { slug },
            select: {
              id: true,
              slug: true,
              title: true,
              bodyHtml: true,
              revision: true,
              bannerId: true,
              coverMediaId: true,
              publishedAt: true,
              updatedAt: true,
            },
          }),
        ),
      );
    if (phase === 'baseline-write') {
      await db.user.create({
        data: {
          email,
          firstName: 'Fixture Editor',
          role: 'STAFF',
          passwordHash: await hashPassword(password),
          permissionGrants: { create: { permission: 'CMS_ACCESS' } },
          authorProfile: {
            create: {
              slug,
              jobTitle: 'Editor',
              bio: 'Fixture',
              linkedinUrl: '',
            },
          },
        },
      });
    }
    const http = request(await app.getUrl());
    const login = await http
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };
    const png = await sharp({
      create: { width: 2, height: 3, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer();
    const file = { filename: 'fixture.png', contentType: 'image/png' };
    const createBanner = () =>
      http
        .post('/cms/banners')
        .set(auth)
        .field('title', `Banner ${phase}`)
        .field('description', 'Fixture banner')
        .attach('image', png, file)
        .expect(201);

    if (phase === 'baseline-write') {
      const banner = (await createBanner()).body.data;
      const category = (
        await http
          .post('/cms/categories')
          .set(auth)
          .send({ name: 'Sidebar Compatibility' })
          .expect(201)
      ).body.data;
      const cover = (
        await http
          .post('/cms/articles/assets')
          .set(auth)
          .field('kind', 'ARTICLE_COVER')
          .attach('file', png, file)
          .expect(201)
      ).body.data;
      const input = {
        slug,
        bannerId: banner.id,
        categoryId: category.id,
        coverMediaId: cover.id,
        coverImageAlt: 'Cover',
        title: 'Old article',
        metaDescription: 'Fixture description',
        keyPoints: ['Fixture'],
        bodyHtml: '<p>Fixture.</p>',
        tagIds: [],
      };
      await http.post('/cms/articles').set(auth).send(input).expect(201);
      await writeFile(
        receipt,
        JSON.stringify({
          input,
          article: await snapshotArticle(),
        } satisfies Receipt),
      );
    } else {
      const prior: Receipt = JSON.parse(await readFile(receipt, 'utf8'));
      await http
        .get(`/articles/${slug}`)
        .expect(200)
        .expect(({ body }) => expect(body.data.title).toBe('Old article'));
      expect(await snapshotArticle()).toEqual(prior.article);
      if (phase === 'candidate-write') {
        const empty = await db.$queryRaw<
          unknown[]
        >`SELECT "key", "imageMediaId", "imageAlt", "linkUrl", "openInNewTab", "version", "updatedById" FROM "ArticleSidebarCtaSettings"`;
        expect(empty).toEqual([
          {
            key,
            imageMediaId: null,
            imageAlt: null,
            linkUrl: null,
            openInNewTab: false,
            version: 0,
            updatedById: null,
          },
        ]);
        await http
          .get(publicPath)
          .expect(200)
          .expect(({ body }) => expect(body.data).toBeNull());
        const sidebar: NonNullable<Receipt['sidebar']> = (
          await http
            .put(cmsPath)
            .set(auth)
            .field('version', '0')
            .field('imageAlt', 'Fixture CTA')
            .field('linkUrl', '/layanan#cta')
            .field('openInNewTab', 'true')
            .attach('image', png, file)
            .expect(200)
        ).body.data;
        expect(sidebar.version).toBe(1);
        await http
          .get(publicPath)
          .expect(200)
          .expect(({ body }) =>
            expect(body.data.image.id).toBe(sidebar.image.id),
          );
        expect(put).toHaveBeenCalledTimes(1);
        expect(await snapshotArticle()).toEqual(prior.article);
        await writeFile(
          receipt,
          JSON.stringify({ ...prior, sidebar } satisfies Receipt),
        );
      } else {
        const sidebar = prior.sidebar;
        if (!sidebar)
          throw new Error('Candidate receipt has no sidebar setting');
        const banner = (await createBanner()).body.data;
        await http
          .put(`/cms/articles/${String(prior.article.id)}`)
          .set(auth)
          .send({
            ...prior.input,
            bannerId: banner.id,
            title: 'Baseline wrote after migration',
          })
          .expect(200);
        await http
          .get(`/articles/${slug}`)
          .expect(200)
          .expect(({ body }) =>
            expect(body.data).toMatchObject({
              title: 'Baseline wrote after migration',
              banner: { id: banner.id },
            }),
          );
        // The previous API can read the gallery row, but DELETE must fail before storage is touched.
        const gallery = (
          await http
            .get('/cms/articles/assets?kind=BANNER_ILLUSTRATION')
            .set(auth)
            .expect(200)
        ).body.data;
        expect(gallery.items).toContainEqual(
          expect.objectContaining({ id: sidebar.image.id }),
        );
        await http
          .delete(`/cms/articles/assets/${sidebar.image.id}`)
          .set(auth)
          .expect(500)
          .expect(({ body }) => expect(body.error.code).toBe('INTERNAL_ERROR'));
        expect(remove).not.toHaveBeenCalled();
        // Raw SQL is only for the new table the baseline client does not know.
        const rows = await db.$queryRaw<unknown[]>`
          SELECT s."key", s."imageAlt", s."linkUrl", s."openInNewTab", s."version",
            s."updatedById", s."updatedAt", m.id AS "imageMediaId"
          FROM "ArticleSidebarCtaSettings" s JOIN "MediaAsset" m ON m.id = s."imageMediaId"
        `;
        expect(rows).toEqual([
          {
            key,
            imageMediaId: sidebar.image.id,
            imageAlt: sidebar.imageAlt,
            linkUrl: sidebar.linkUrl,
            openInNewTab: true,
            version: sidebar.version,
            updatedById: sidebar.updatedById,
            updatedAt: new Date(sidebar.updatedAt),
          },
        ]);
      }
    }
    expect(unexpected).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
