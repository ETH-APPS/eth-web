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
import { RmbRateProvider } from '../../src/rmb-rate/rmb-rate-provider.js';

const email = 'banner-compat@example.test';
const password = 'synthetic-banner-compat-password';
const slug = 'banner-migration-compatibility';

it('keeps candidate mobile media intact across old API banner/article reads and writes', async () => {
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
  ) {
    throw new Error(
      'Start the banner scenario on a verified migration fixture',
    );
  }
  const unexpected = vi.fn(() => {
    throw new Error('Unexpected external integration call');
  });
  const objects = new Map<string, Buffer>();
  const remove = vi.fn(async (key: string) => {
    objects.delete(key);
  });
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ArticleObjectStorage)
    .useValue({
      objectKey: (dir: string, file: string) => `articles/test/${dir}/${file}`,
      publicUrl: (key: string) => `https://cdn.example.test/${key}`,
      put: async (key: string, body: Buffer) => {
        objects.set(key, body);
      },
      remove,
    })
    .overrideProvider(GoogleTokenVerifier)
    .useValue({ verify: unexpected })
    .overrideProvider(RmbRateProvider)
    .useValue({ fetchRate: unexpected })
    .compile();
  const app = module.createNestApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const db = app.get(PrismaService);
    const [actual] = await db.$queryRaw<{ identity: string }[]>`
      SELECT system_identifier::text || ':' || oid::text AS identity
      FROM pg_control_system(), pg_database WHERE datname = current_database()
    `;
    expect(actual.identity).toBe(identity);
    if (phase === 'baseline-write') {
      await db.user.create({
        data: {
          email,
          firstName: 'Fixture Editor',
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
    const bannerForm = (id?: string) =>
      (id ? http.put(`/cms/banners/${id}`) : http.post('/cms/banners'))
        .set(auth)
        .field('title', `Banner ${phase}`)
        .field('description', 'Fixture banner');
    const read = async () =>
      (await http.get(`/articles/${slug}`).expect(200)).body.data;
    if (phase === 'baseline-write') {
      const created = (
        await bannerForm().attach('image', png, file).expect(201)
      ).body.data;
      const category = (
        await http
          .post('/cms/categories')
          .set(auth)
          .send({ name: 'Banner Compatibility' })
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
        bannerId: created.id,
        categoryId: category.id,
        coverMediaId: cover.id,
        coverImageAlt: 'Cover',
        title: 'Fixture article',
        metaDescription: 'Fixture description',
        keyPoints: ['Fixture'],
        bodyHtml: '<p>Fixture.</p>',
        tagIds: [],
      };
      await http.post('/cms/articles').set(auth).send(input).expect(201);
      expect((await read()).banner).toEqual(created);
      await writeFile(receipt, JSON.stringify({ input, created }));
    } else {
      const prior: {
        input: Record<string, unknown>;
        created: { id: string; image: { id: string } };
        mobile?: { id: string; url: string; alt: string };
      } = JSON.parse(await readFile(receipt, 'utf8'));
      const article = await read();
      expect(article.banner.image).toEqual(prior.created.image);
      if (phase === 'candidate-write') {
        expect(article.banner).toMatchObject({
          mobileImage: null,
          mobileImageAlt: null,
        });
        const alt = 'Aksesibilitas mobile';
        const changed = (
          await bannerForm(prior.created.id)
            .field('mobileImageAlt', alt)
            .attach('mobileImage', png, file)
            .expect(200)
        ).body.data;
        expect(changed.mobileImageAlt).toBe(alt);
        expect((await read()).banner).toEqual(changed);
        expect(objects.size).toBe(1);
        await writeFile(
          receipt,
          JSON.stringify({ ...prior, mobile: { ...changed.mobileImage, alt } }),
        );
      } else {
        const mobile = prior.mobile!;
        expect(article.banner).not.toHaveProperty('mobileImage');
        const changed = (
          await bannerForm(prior.created.id)
            .attach('image', png, file)
            .expect(200)
        ).body.data;
        expect(changed.image.id).not.toBe(prior.created.image.id);
        await http
          .put(`/cms/articles/${article.id}`)
          .set(auth)
          .send({ ...prior.input, title: 'Old API article edit' })
          .expect(200);
        expect(await read()).toMatchObject({
          title: 'Old API article edit',
          banner: changed,
        });
        await bannerForm().attach('image', png, file).expect(201);
        const removals = remove.mock.calls.length;
        const deletion = await http
          .delete(`/cms/articles/assets/${mobile.id}`)
          .set(auth);
        expect(deletion.status).toBeGreaterThanOrEqual(400);
        expect(remove).toHaveBeenCalledTimes(removals);
        // Use raw SQL only for columns the old generated Prisma client cannot see.
        const [retained] = await db.$queryRaw<
          { id: string; url: string; alt: string }[]
        >`
          SELECT m.id, m."publicUrl" AS url, b."mobileImageAlt" AS alt
          FROM "ArticleBanner" b JOIN "MediaAsset" m ON m.id = b."mobileImageMediaId"
          WHERE b.id = ${prior.created.id}::uuid
        `;
        expect(retained).toEqual({
          id: mobile.id,
          url: mobile.url,
          alt: mobile.alt,
        });
      }
    }
    expect(unexpected).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
