import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

const publicPath = '/pages/import-china-guide';
const cmsPath = `/cms${publicPath}`;
const key = 'IMPORT_CHINA_GUIDE';
const content = {
  eyebrow: 'Panduan',
  title: 'Judul uji',
  intro: 'Pengantar uji',
  keyPoints: ['Poin uji'],
  tagIds: [] as string[],
  authorId: null as string | null,
  seoTitle: 'SEO uji',
  seoDescription: 'Deskripsi uji',
  seoKeywords: ['impor'],
  bodyHtml:
    '<h2 id="persiapan-impor">Persiapan</h2><h3 id="barang-boleh-diimpor">Barang</h3><p><a href="/artikel">Artikel</a></p><table><thead><tr><th scope="col">Jenis</th></tr></thead><tbody><tr><td>Udara</td></tr></tbody></table>',
  faq: {
    title: 'FAQ',
    subtitle: 'Tanya jawab',
    items: [{ question: 'Pertanyaan?', answerHtml: '<p>Jawaban</p>' }],
  },
};

describe('Import guide HTTP workflow', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let backedUp = false;
  let token: string;
  let forbidden: string;
  let authorId: string;
  let withoutProfile: string;
  const prefix = randomUUID();

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url || !new URL(url).pathname.endsWith('_test'))
      throw new Error('Requires a *_test database');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await configureLogging(app);
    setupApiDocs(app);
    await app.init();
    prisma = app.get(PrismaService);
    const seed = await request(app.getHttpServer()).get(publicPath).expect(200);
    expect(seed.body.data).toMatchObject({
      key,
      title: 'Cara Import Barang dari China ke Indonesia untuk Bisnis',
    });
    expect(seed.body.data).not.toHaveProperty('structuredTitle');
    expect(seed.body.data).not.toHaveProperty('structuredDescription');
    expect(
      seed.body.data.tags.map((tag: { name: string }) => tag.name),
    ).toEqual(['FCL Cargo', 'Sea Freight']);
    await prisma.$executeRaw`CREATE TABLE editorial_import_guide_test_backup AS SELECT * FROM "EditorialPage"`;
    backedUp = true;
    await prisma.editorialPage.deleteMany();
    const password = 'test-password-guide';
    const passwordHash = await hashPassword(password);
    for (const permitted of [true, false]) {
      const email = `${prefix}-${permitted}@example.test`;
      const account = await prisma.user.create({
        data: {
          email,
          firstName: 'Guide',
          role: 'STAFF',
          passwordHash,
          ...(permitted
            ? { permissionGrants: { create: { permission: 'CMS_ACCESS' } } }
            : {}),
        },
      });
      withoutProfile = account.id;
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password })
        .expect(200);
      if (permitted) token = response.body.data.accessToken as string;
      else forbidden = response.body.data.accessToken as string;
    }
    const author = await prisma.authorProfile.create({
      data: {
        slug: `guide-${prefix}`,
        jobTitle: 'Penulis uji',
        bio: 'Profil panduan',
        linkedinUrl: '',
        user: {
          create: {
            email: `${prefix}-author@example.test`,
            firstName: 'Penulis',
            lastName: 'Panduan',
            avatarUrl: 'https://example.test/guide-author.webp',
          },
        },
      },
    });
    authorId = author.userId;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.refreshSession.deleteMany({
        where: { user: { email: { startsWith: prefix } } },
      });
      await prisma.user.deleteMany({
        where: { email: { startsWith: prefix } },
      });
      if (backedUp) {
        await prisma.$transaction([
          prisma.editorialPage.deleteMany(),
          prisma.$executeRaw`INSERT INTO "EditorialPage" SELECT * FROM editorial_import_guide_test_backup`,
          prisma.$executeRaw`DROP TABLE editorial_import_guide_test_backup`,
        ]);
      }
    }
    await app?.close();
  });

  it('atomically saves the live singleton and leaves legacy drafts untouched', async () => {
    const http = request(app.getHttpServer());
    const get = () => http.get(cmsPath).auth(token, { type: 'bearer' });
    const save = (version: number, values: typeof content) =>
      http
        .put(cmsPath)
        .auth(token, { type: 'bearer' })
        .send({ version, content: values });
    await http.get(cmsPath).expect(401);
    await http.get(`${cmsPath}/authors`).expect(401);
    await http
      .get(`${cmsPath}/authors`)
      .auth(forbidden, { type: 'bearer' })
      .expect(403);
    const options = (
      await http
        .get(`${cmsPath}/authors`)
        .auth(token, { type: 'bearer' })
        .expect(200)
    ).body.data;
    expect(options).toContainEqual({
      id: authorId,
      name: 'Penulis Panduan',
      slug: `guide-${prefix}`,
    });
    expect(options).not.toContainEqual(
      expect.objectContaining({ id: withoutProfile }),
    );
    await http
      .put(cmsPath)
      .auth(forbidden, { type: 'bearer' })
      .send({ version: 0, content })
      .expect(403);
    await http.put(cmsPath).send({ version: 0, content }).expect(401);
    await http
      .put(`${cmsPath}/draft`)
      .auth(token, { type: 'bearer' })
      .expect(404);
    await http
      .post(`${cmsPath}/publish`)
      .auth(token, { type: 'bearer' })
      .expect(404);
    await http.get(publicPath).expect(404);
    expect((await get().expect(200)).body.data).toEqual({
      key,
      draft: null,
      published: null,
      version: 0,
    });
    const docs = await http.get('/docs-json').expect(200);
    expect(docs.body.paths[publicPath].get.responses['200']).toBeDefined();
    for (const bodyHtml of [
      content.bodyHtml + '<script>bad</script>',
      '<h2 id="valid">Test</h2><p><a href="javascript:bad">Link</a></p>',
      '<h2 id="sama">A</h2><h3 id="sama">B</h3>',
      '<h2 id="a">Sama</h2><h3 id="b">Sama</h3>',
    ]) {
      const invalid = await save(0, { ...content, bodyHtml }).expect(400);
      expect(invalid.body.error.fields.bodyHtml).toHaveLength(1);
    }
    await save(0, { ...content, tagIds: [randomUUID()] }).expect(400);
    for (const id of [randomUUID(), withoutProfile]) {
      expect(
        (await save(0, { ...content, authorId: id }).expect(400)).body.error
          .fields.authorId,
      ).toEqual(['INVALID_REFERENCE']);
    }
    const legacy = { ...content, structuredTitle: 'Tidak diterima lagi' };
    expect(
      (await save(0, legacy).expect(400)).body.error.fields[
        'content.structuredTitle'
      ],
    ).toEqual(['UNKNOWN_FIELD']);
    const invalidFaq = await save(0, {
      ...content,
      faq: { ...content.faq, items: [{ question: '', answerHtml: '' }] },
    }).expect(400);
    expect(invalidFaq.body.error.fields['faq.items.0.question']).toEqual([
      'REQUIRED',
    ]);
    await http.get(publicPath).expect(404);
    const oldDraft = {
      ...content,
      title: 'Draft lama belum tayang',
      structuredTitle: 'Data lama',
    };
    await prisma.editorialPage.create({ data: { key, draft: oldDraft } });
    const concurrent = await Promise.all([save(0, content), save(0, content)]);
    expect(
      concurrent.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    const first = (await http.get(publicPath).expect(200)).body.data;
    expect(first.title).toBe(content.title);
    expect(first.revision).toBe(1);
    expect(first.bodyHtml).toContain('<th scope="col">Jenis</th>');
    expect(first.bodyHtml).toContain('rel="noopener noreferrer"');
    await save(0, { ...content, title: 'Stale' }).expect(409);
    await save(1, { ...content, seoTitle: '  ' }).expect(400);
    expect((await http.get(publicPath).expect(200)).body.data).toEqual(first);
    const second = (
      await save(1, {
        ...content,
        title: 'Judul kedua',
        seoTitle: 'SEO kedua',
        authorId,
      }).expect(200)
    ).body.data;
    const live = await http
      .get(publicPath)
      .expect(200)
      .expect('cache-control', 'no-store');
    expect(live.body.data).toEqual(second.published);
    expect(live.body.data).not.toHaveProperty('draft');
    expect(second.version).toBe(2);
    expect(second.draft.title).toBe(oldDraft.title);
    expect((await get().expect(200)).body.data.draft).toEqual(second.draft);
    expect(
      (await prisma.editorialPage.findUniqueOrThrow({ where: { key } })).draft,
    ).toEqual(oldDraft);
    expect(second.published).toMatchObject({
      title: 'Judul kedua',
      seoTitle: 'SEO kedua',
      publishedAt: first.publishedAt,
      revision: 2,
      authorId,
      author: {
        id: authorId,
        name: 'Penulis Panduan',
        slug: `guide-${prefix}`,
        jobTitle: 'Penulis uji',
        bio: 'Profil panduan',
      },
    });
    expect(second.published.author).not.toHaveProperty('email');
    expect((await http.get(publicPath).expect(200)).body.data.author.avatarUrl)
      .toBe('https://example.test/guide-author.webp');
    expect(second.published.updatedAt).not.toBe(first.updatedAt);
    await http.get('/articles/cara-import-barang-dari-china').expect(404);
    await prisma.authorProfile.delete({ where: { userId: authorId } });
    expect(
      (await save(2, { ...content, authorId }).expect(400)).body.error.fields
        .authorId,
    ).toEqual(['INVALID_REFERENCE']);
    expect(
      (await http.get(publicPath).expect(200)).body.data.author,
    ).toBeNull();
  });
});
