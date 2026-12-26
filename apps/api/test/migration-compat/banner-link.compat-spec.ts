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

const email = 'banner-link-compat@example.test';
const password = 'synthetic-banner-link-password';
const slug = 'banner-link-compat';
const linkUrl = '/layanan?from=banner#konsultasi';

it('preserves old banner, article and draft data and the candidate URL across an old writer', async () => {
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
    throw new Error('Requires a verified disposable migration fixture');

  const unexpected = vi.fn(() => {
    throw new Error('Unexpected integration call');
  });
  const put = vi.fn();
  const remove = vi.fn();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ArticleObjectStorage)
    .useValue({
      objectKey: (dir: string, name: string) => `articles/test/${dir}/${name}`,
      publicUrl: (key: string) => `https://cdn.example.test/${key}`,
      put,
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
    const form = (id?: string, title = 'Fixture banner') =>
      (id ? http.put(`/cms/banners/${id}`) : http.post('/cms/banners'))
        .set(auth)
        .field('title', title)
        .field('description', 'Fixture description');
    const state = async (bannerId: string, draftId: string) => {
      const [rows] = await db.$queryRaw<
        { banner: Record<string, unknown>; article: unknown; draft: unknown }[]
      >`
        SELECT to_jsonb(b) - 'linkUrl' AS banner,
               to_jsonb(a) AS article, to_jsonb(d) AS draft
        FROM "ArticleBanner" b JOIN "Article" a ON a."bannerId" = b.id
        CROSS JOIN "ArticleDraft" d WHERE b.id = ${bannerId}::uuid AND d.id = ${draftId}::uuid
      `;
      return rows;
    };
    const read = async () =>
      (await http.get(`/articles/${slug}`).expect(200)).body.data;
    if (phase === 'baseline-write') {
      const { id: bannerId } = (
        await form().attach('image', png, file).expect(201)
      ).body.data;
      const category = (
        await http
          .post('/cms/categories')
          .set(auth)
          .send({ name: 'Banner Link Compatibility' })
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
        bannerId,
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
      const { id: draftId } = (
        await http
          .post('/cms/article-drafts')
          .set(auth)
          .send({ ...input, slug: `${slug}-draft` })
          .expect(201)
      ).body.data;
      expect((await read()).banner.id).toBe(bannerId);
      await writeFile(
        receipt,
        JSON.stringify({
          bannerId,
          draftId,
          rows: await state(bannerId, draftId),
        }),
      );
    } else {
      const {
        bannerId,
        draftId,
        rows,
      }: {
        bannerId: string;
        draftId: string;
        rows: Awaited<ReturnType<typeof state>>;
      } = JSON.parse(await readFile(receipt, 'utf8'));
      const before = await read();
      if (phase === 'candidate-write') {
        expect(await state(bannerId, draftId)).toEqual({
          ...rows,
          banner: {
            mobileImageMediaId: null,
            mobileImageAlt: null,
            ...rows.banner,
          },
        });
        expect(before.banner.linkUrl).toBeNull();
        const draft = await http
          .get(`/cms/article-drafts/${draftId}`)
          .set(auth)
          .expect(200);
        expect(draft.body.data.payload.banner.linkUrl).toBeNull();
        const updated = await form(bannerId)
          .field('linkUrl', linkUrl)
          .expect(200);
        expect(updated.body.data).toEqual({ ...before.banner, linkUrl });
        expect(put).not.toHaveBeenCalled();
        expect(remove).not.toHaveBeenCalled();
        expect((await read()).banner.linkUrl).toBe(linkUrl);
      } else {
        expect(before.banner).not.toHaveProperty('linkUrl');
        await form(bannerId, 'Old API text edit').expect(200);
        const updated = await form(bannerId, 'Old API image edit')
          .attach('image', png, file)
          .expect(200);
        expect(updated.body.data.image.id).not.toBe(before.banner.image.id);
        expect((await read()).banner).toEqual(updated.body.data);
        await http.get(`/cms/article-drafts/${draftId}`).set(auth).expect(200);
        const [retained] = await db.$queryRaw<{ linkUrl: string }[]>`
          SELECT "linkUrl" FROM "ArticleBanner" WHERE id = ${bannerId}::uuid
        `;
        expect(retained.linkUrl).toBe(linkUrl);
      }
      const after = await state(bannerId, draftId);
      expect(after.article).toEqual(rows.article);
      expect(after.draft).toEqual(rows.draft);
    }
    expect(unexpected).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
