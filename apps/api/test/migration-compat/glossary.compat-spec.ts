import { readFile, writeFile } from 'node:fs/promises';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { ArticleObjectStorage } from '../../src/articles/article-object-storage.js';
import { GoogleTokenVerifier } from '../../src/auth/google-token-verifier.js';
import { hashPassword } from '../../src/auth/password.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { configureHttp } from '../../src/http/configure-http.js';
import { configureLogging } from '../../src/logging/configure-logging.js';
import { RmbRateProvider } from '../../src/rmb-rate/rmb-rate-provider.js';

const email = 'migration-compat@example.test';
const password = 'synthetic-migration-compat-password';
const slug = 'migration-compat-guide';
const title = 'Migration Compatibility Guide';
const keywords = {
  linked: 'Baseline Linked Freight',
  standalone: 'Baseline Standalone Freight',
  edited: 'Candidate Edited Freight',
  candidate: 'Candidate Standalone Freight',
  returned: 'Rollback Relinked Freight',
};

async function provision(db: PrismaService) {
  const editor = await db.user.create({
    data: {
      email,
      firstName: 'Fixture Editor',
      passwordHash: await hashPassword(password),
      permissionGrants: { create: { permission: 'CMS_ACCESS' } },
      authorProfile: {
        create: {
          slug: 'migration-compat-editor',
          jobTitle: 'Writer',
          bio: 'Synthetic author',
          linkedinUrl: '',
        },
      },
    },
  });
  const category = await db.articleCategory.create({
    data: { slug, name: title, normalizedName: title.toLowerCase() },
  });
  const media = async (kind: 'ARTICLE_COVER' | 'BANNER_ILLUSTRATION') =>
    db.mediaAsset.create({
      data: {
        kind,
        objectKey: `${slug}/${kind}.webp`,
        publicUrl: `https://cdn.example.test/${slug}/${kind}.webp`,
        sizeBytes: 128,
        mimeType: 'image/webp',
        width: 800,
        height: 400,
        uploadedById: editor.id,
      },
    });
  const cover = await media('ARTICLE_COVER');
  const bannerImage = await media('BANNER_ILLUSTRATION');
  const banner = await db.articleBanner.create({
    data: {
      title,
      description: 'Synthetic banner',
      imageMediaId: bannerImage.id,
      createdById: editor.id,
    },
  });
  return {
    title,
    slug,
    metaDescription: 'Synthetic freight guide',
    coverMediaId: cover.id,
    coverImageAlt: 'Synthetic cover',
    bodyHtml: '<p>Synthetic freight guide.</p>',
    keyPoints: ['Fixture point'],
    categoryId: category.id,
    tagIds: [],
    bannerId: banner.id,
  };
}

type Article = { id: string; title: string; slug: string };
type Entry = { id: string; keyword: string; article: Article | null };

it('preserves linked and nullable glossary data through this application phase', async () => {
  const {
    COMPAT_PHASE: phase,
    COMPAT_DB_ID: identity,
    COMPAT_RECEIPT: receipt,
    DATABASE_URL: url,
  } = process.env;
  if (
    phase !== 'baseline-write' &&
    phase !== 'candidate-write' &&
    phase !== 'baseline-return'
  )
    throw new Error('Start the compatibility scenario using run.mjs');
  if (
    !receipt ||
    !identity ||
    !/^\d+:\d+$/.test(identity) ||
    !url ||
    !/^postgresql:\/\/compat_fixture:[a-f0-9-]+@127\.0\.0\.1:[1-9]\d*\/migration_compat_test$/.test(
      url,
    )
  )
    throw new Error('Missing verified loopback fixture from run.mjs');

  const unexpected = vi.fn(() => {
    throw new Error('Unexpected external integration call');
  });
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ArticleObjectStorage)
    .useValue({
      put: unexpected,
      remove: unexpected,
      objectKey: unexpected,
      publicUrl: unexpected,
    })
    .overrideProvider(GoogleTokenVerifier)
    .useValue({ verify: unexpected })
    .overrideProvider(RmbRateProvider)
    .useValue({ fetchRate: unexpected })
    .compile();
  const app = module.createNestApplication<NestExpressApplication>();
  try {
    await configureLogging(app);
    configureHttp(app);
    await app.listen(0, '127.0.0.1');
    const db = app.get(PrismaService);
    const [actual] = await db.$queryRaw<{ identity: string }[]>`
      SELECT system_identifier::text || ':' || oid::text AS identity
      FROM pg_control_system(), pg_database WHERE datname = current_database()
    `;
    expect(actual?.identity).toBe(identity);
    const articleInput =
      phase === 'baseline-write' ? await provision(db) : undefined;
    const http = request(await app.getUrl());
    const login = await http.post('/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };
    if (articleInput) {
      const created = await http
        .post('/cms/articles')
        .set(auth)
        .send(articleInput);
      expect(created.status).toBe(201);
    }
    const readArticle = async (): Promise<Article> => {
      const response = await http.get(`/articles/${slug}`).expect(200);
      const {
        id,
        title: actualTitle,
        slug: actualSlug,
      }: Article = response.body.data;
      expect(typeof id).toBe('string');
      expect(actualTitle).toBe(title);
      expect(actualSlug).toBe(slug);
      return { id, slug: actualSlug, title: actualTitle };
    };
    const article = await readArticle();
    const create = async (
      keyword: string,
      articleId: string | null,
    ): Promise<Entry> =>
      (
        await http
          .post('/cms/glossary')
          .set(auth)
          .send({ keyword, articleId })
          .expect(201)
      ).body.data;
    const update = async (
      entry: Entry,
      keyword: string,
      articleId: string,
    ): Promise<Entry> =>
      (
        await http
          .put(`/cms/glossary/${entry.id}`)
          .set(auth)
          .send({ keyword, articleId })
          .expect(200)
      ).body.data;
    const list = async (expected: Array<[string, Article | null]>) => {
      const published = await http.get('/glossary').expect(200);
      const cms = await http.get('/cms/glossary').set(auth).expect(200);
      const items: Entry[] = cms.body.data.items;
      expect(cms.body.data.pagination.total).toBe(expected.length);
      expect(published.body.data).toEqual(items);
      expect(items).toHaveLength(expected.length);
      for (const [keyword, target] of expected) {
        expect(items).toContainEqual(
          expect.objectContaining({ keyword, article: target }),
        );
      }
      return (keyword: string) => {
        const entry = items.find((item) => item.keyword === keyword);
        if (!entry) throw new Error(`Missing fixture entry: ${keyword}`);
        return entry;
      };
    };

    if (phase === 'baseline-write') {
      const linked = await create(keywords.linked, article.id);
      const standalone = await create(keywords.standalone, null);
      const entry = await list([
        [keywords.linked, article],
        [keywords.standalone, null],
      ]);
      expect(entry(keywords.linked)).toEqual(linked);
      expect(entry(keywords.standalone)).toEqual(standalone);
    } else if (phase === 'candidate-write') {
      const before = await list([
        [keywords.linked, article],
        [keywords.standalone, null],
      ]);
      const edited = await update(
        before(keywords.linked),
        keywords.edited,
        article.id,
      );
      expect(edited.id).toBe(before(keywords.linked).id);
      const added = await create(keywords.candidate, null);
      const after = await list([
        [keywords.edited, article],
        [keywords.standalone, null],
        [keywords.candidate, null],
      ]);
      expect(after(keywords.edited)).toEqual(edited);
      expect(after(keywords.candidate)).toEqual(added);
      await writeFile(receipt, JSON.stringify({ edited, added }), {
        flag: 'wx',
        mode: 0o600,
      });
    } else {
      const before = await list([
        [keywords.edited, article],
        [keywords.standalone, null],
        [keywords.candidate, null],
      ]);
      const written: { edited: Entry; added: Entry } = JSON.parse(
        await readFile(receipt, 'utf8'),
      );
      expect(before(keywords.edited)).toEqual(written.edited);
      expect(before(keywords.candidate)).toEqual(written.added);
      const relinked = await update(
        before(keywords.standalone),
        keywords.returned,
        article.id,
      );
      expect(relinked.id).toBe(before(keywords.standalone).id);
      const after = await list([
        [keywords.edited, article],
        [keywords.returned, article],
        [keywords.candidate, null],
      ]);
      expect(after(keywords.returned)).toEqual(relinked);
      expect(after(keywords.edited)).toEqual(before(keywords.edited));
      expect(after(keywords.candidate)).toEqual(before(keywords.candidate));
    }
    expect(await readArticle()).toEqual(article);
    expect(unexpected).not.toHaveBeenCalled();
    console.log(
      `${phase}: DB ${identity}; Prisma Client ${Prisma.prismaVersion.client}; HTTP assertions passed`,
    );
  } finally {
    await app.close();
  }
});
