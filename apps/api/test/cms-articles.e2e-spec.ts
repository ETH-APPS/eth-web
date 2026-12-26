import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { MediaKind, UserPermission } from '../src/generated/prisma/client.js';
import { SpacesStorage } from '../src/media/spaces-storage.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

class FakeArticleObjectStorage extends SpacesStorage {
  readonly objects = new Map<string, Buffer>();
  readonly removed: string[] = [];
  failNextPut = false;

  async put(objectKey: string, body: Buffer) {
    if (this.failNextPut) {
      this.failNextPut = false;
      throw new Error('Fake Spaces failure');
    }
    this.objects.set(objectKey, body);
  }

  async remove(objectKey: string) {
    this.removed.push(objectKey);
    this.objects.delete(objectKey);
  }
}

describe('CMS article create API', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let storage: FakeArticleObjectStorage;
  let image: Buffer;
  let cmsToken: string;
  let cmsUserId: string;
  let staffToken: string;
  let incompleteAuthorToken: string;
  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const tagIds: string[] = [];

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
      throw new Error('API tests require a dedicated *_test database');
    }

    storage = new FakeArticleObjectStorage();
    vi.stubEnv('SPACES_ARTICLE_PREFIX', 'articles/test');
    vi.stubEnv('SPACES_CDN_BASE_URL', 'https://cdn.example.test/');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SpacesStorage)
      .useValue(storage)
      .compile();
    app = module.createNestApplication();
    await configureLogging(app);
    setupApiDocs(app);
    await app.init();
    prisma = app.get(PrismaService);
    image = await sharp({
      create: {
        width: 32,
        height: 24,
        channels: 3,
        background: '#c3312f',
      },
    })
      .webp()
      .toBuffer();

    const passwordHash = await argon2.hash('cms-password-123');
    const cmsUser = await prisma.user.create({
      data: {
        email: `cms-${randomUUID()}@example.test`,
        firstName: 'CMS',
        lastName: 'Writer',
        role: 'STAFF',
        passwordHash,
        permissionGrants: {
          create: { permission: UserPermission.CMS_ACCESS },
        },
        authorProfile: {
          create: {
            slug: `cms-writer-${randomUUID()}`,
            jobTitle: 'Penulis ETH Cargo',
            bio: 'Penulis artikel logistik ETH Cargo.',
            linkedinUrl: 'https://www.linkedin.com/in/cms-writer/',
          },
        },
      },
    });
    cmsUserId = cmsUser.id;
    userIds.push(cmsUser.id);
    cmsToken = await login(cmsUser.email, 'cms-password-123');

    const staff = await prisma.user.create({
      data: {
        email: `staff-no-cms-${randomUUID()}@example.test`,
        firstName: 'Staff',
        role: 'STAFF',
        passwordHash,
      },
    });
    userIds.push(staff.id);
    staffToken = await login(staff.email, 'cms-password-123');

    const incompleteAuthor = await prisma.user.create({
      data: {
        email: `cms-no-profile-${randomUUID()}@example.test`,
        firstName: 'Incomplete',
        role: 'STAFF',
        passwordHash,
        permissionGrants: {
          create: { permission: UserPermission.CMS_ACCESS },
        },
      },
    });
    userIds.push(incompleteAuthor.id);
    incompleteAuthorToken = await login(
      incompleteAuthor.email,
      'cms-password-123',
    );
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.articleDraft.deleteMany({
        where: { authorId: { in: userIds } },
      });
      await prisma.articleTagAssignment.deleteMany({
        where: { article: { authorId: { in: userIds } } },
      });
      await prisma.article.deleteMany({
        where: { authorId: { in: userIds } },
      });
      await prisma.articleBanner.deleteMany({
        where: { createdById: { in: userIds } },
      });
      await prisma.mediaAsset.deleteMany({
        where: { uploadedById: { in: userIds } },
      });
      await prisma.articleCategory.deleteMany({
        where: { id: { in: categoryIds } },
      });
      await prisma.articleTag.deleteMany({
        where: { id: { in: tagIds } },
      });
      await prisma.refreshSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userPermissionGrant.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.authorProfile.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app?.close();
    vi.unstubAllEnvs();
  });

  async function login(email: string, password: string) {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return response.body.data.accessToken as string;
  }

  async function uploadAsset(kind: 'ARTICLE_COVER' | 'ARTICLE_BODY') {
    const response = await request(app.getHttpServer())
      .post('/cms/articles/assets')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('kind', kind)
      .attach('file', image, {
        filename: `${kind}.webp`,
        contentType: 'image/webp',
      })
      .expect(201);
    return response.body.data as {
      id: string;
      kind: string;
      url: string;
      width: number;
      height: number;
    };
  }

  async function createCategory(name = `Category ${randomUUID()}`) {
    const response = await request(app.getHttpServer())
      .post('/cms/categories')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({ name })
      .expect(201);
    categoryIds.push(response.body.data.id);
    return response.body.data as { id: string; name: string; slug: string };
  }

  async function createTag(name = `Tag ${randomUUID()}`) {
    const response = await request(app.getHttpServer())
      .post('/cms/tags')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({ name })
      .expect(201);
    tagIds.push(response.body.data.id);
    return response.body.data as { id: string; name: string; slug: string };
  }

  async function createBanner() {
    const response = await request(app.getHttpServer())
      .post('/cms/banners')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('title', 'Konsultasikan Kebutuhan Impor Anda')
      .field('description', 'Tim ETH Cargo siap membantu proses impor Anda.')
      .attach('image', image, {
        filename: 'banner.webp',
        contentType: 'image/webp',
      })
      .expect(201);
    return response.body.data as {
      id: string;
      isDefault: boolean;
      image: { id: string; url: string };
    };
  }

  function bannerForm(id?: string) {
    const http = request(app.getHttpServer());
    return (id ? http.put(`/cms/banners/${id}`) : http.post('/cms/banners'))
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('title', 'Konsultasi impor')
      .field('description', 'Tim kami siap membantu.');
  }

  const webp = { filename: 'banner.webp', contentType: 'image/webp' };

  function withMobile(form: request.Test, alt = '  Ilustrasi pengiriman  ') {
    return form.field('mobileImageAlt', alt).attach('mobileImage', image, webp);
  }

  it('documents protected CMS endpoints and multipart uploads in OpenAPI', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    const document = response.body;
    expect(document.paths['/cms/articles/assets'].post.security).toEqual([
      { bearer: [] },
    ]);
    expect(
      document.paths['/cms/articles/assets'].post.requestBody.content[
        'multipart/form-data'
      ].schema.properties.file,
    ).toMatchObject({ type: 'string', format: 'binary' });
    const bannerCreate =
      document.paths['/cms/banners'].post.requestBody.content[
        'multipart/form-data'
      ].schema;
    const bannerUpdate =
      document.paths['/cms/banners/{id}'].put.requestBody.content[
        'multipart/form-data'
      ].schema;
    expect(bannerCreate.required).toEqual(['title', 'description', 'image']);
    expect(bannerCreate.properties.mobileImage).toMatchObject({
      format: 'binary',
    });
    expect(bannerCreate.properties).not.toHaveProperty('removeMobileImage');
    expect(bannerUpdate.required).toEqual(['title', 'description']);
    expect(bannerUpdate.properties.removeMobileImage.type).toBe('boolean');
    for (const schema of [bannerCreate, bannerUpdate]) {
      expect(schema.additionalProperties).toBe(false);
      expect(schema.properties.linkUrl).toMatchObject({
        type: 'string',
        maxLength: 2048,
      });
    }
    expect(
      document.components.schemas.ArticleBannerResponseDto.properties,
    ).toMatchObject({
      mobileImage: { nullable: true },
      mobileImageAlt: { nullable: true, maxLength: 300 },
      linkUrl: { type: 'string', nullable: true, maxLength: 2048 },
    });
    expect(
      document.paths['/cms/banners'].post.requestBody.content[
        'multipart/form-data'
      ].schema.properties.image,
    ).toMatchObject({ type: 'string', format: 'binary' });
    expect(document.paths['/cms/articles'].post).toBeDefined();
    expect(document.paths['/cms/articles'].post.tags).toEqual(['Articles']);
    expect(document.paths['/cms/banners'].post.tags).toEqual([
      'Article banners',
    ]);
    expect(document.paths['/cms/categories'].post.tags).toEqual([
      'Article taxonomy',
    ]);
    expect(document.paths['/articles'].get.security ?? []).toEqual([]);
  });

  it('returns CMS permissions and author profile from the existing auth API', async () => {
    const response = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(200);
    expect(response.body.data).toMatchObject({
      id: cmsUserId,
      permissions: ['CMS_ACCESS'],
      authorProfile: {
        jobTitle: 'Penulis ETH Cargo',
        linkedinUrl: 'https://www.linkedin.com/in/cms-writer/',
      },
    });
  });

  it.each([
    ['get', '/cms/categories'],
    ['post', '/cms/categories'],
    ['get', '/cms/tags'],
    ['post', '/cms/tags'],
    ['get', '/cms/banners'],
    ['post', '/cms/banners'],
    ['post', '/cms/articles/assets'],
    ['post', '/cms/articles'],
  ] as const)(
    'protects %s %s with authentication and CMS permission',
    async (method, path) => {
      await request(app.getHttpServer())[method](path).expect(401);
      await request(app.getHttpServer())
        [method](path)
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(403);
    },
  );

  it('requires an author profile before publishing', async () => {
    await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${incompleteAuthorToken}`)
      .send({
        title: 'Artikel tanpa profil',
        slug: `missing-profile-${randomUUID()}`,
        metaDescription: 'Artikel ini tidak boleh diterbitkan.',
        coverMediaId: randomUUID(),
        coverImageAlt: 'Cover',
        bodyHtml: '<p>Isi artikel.</p>',
        keyPoints: ['Poin'],
        categoryId: randomUUID(),
        tagIds: [],
        bannerId: randomUUID(),
      })
      .expect(409)
      .expect((response) => {
        expect(response.body.error.code).toBe('AUTHOR_PROFILE_REQUIRED');
      });
  });

  it('uploads cover and body images into article-specific object keys', async () => {
    const cover = await uploadAsset('ARTICLE_COVER');
    const body = await uploadAsset('ARTICLE_BODY');
    expect(cover).toMatchObject({
      kind: 'ARTICLE_COVER',
      width: 32,
      height: 24,
    });
    expect(body).toMatchObject({ kind: 'ARTICLE_BODY', width: 32, height: 24 });
    expect(cover.url).toMatch(
      /^https:\/\/cdn\.example\.test\/articles\/test\/covers\/[\w-]+\.webp$/,
    );
    expect(body.url).toMatch(
      /^https:\/\/cdn\.example\.test\/articles\/test\/body\/[\w-]+\.webp$/,
    );
    expect(storage.objects.size).toBeGreaterThanOrEqual(2);
  });

  it('rejects unsupported and oversized files without creating media', async () => {
    const before = await prisma.mediaAsset.count({
      where: { uploadedById: cmsUserId },
    });
    await request(app.getHttpServer())
      .post('/cms/articles/assets')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('kind', 'ARTICLE_COVER')
      .attach('file', Buffer.from('<svg></svg>'), {
        filename: 'image.svg',
        contentType: 'image/svg+xml',
      })
      .expect(400)
      .expect((response) => {
        expect(response.body.error.fields.file).toEqual(['UNSUPPORTED_FORMAT']);
      });
    await request(app.getHttpServer())
      .post('/cms/articles/assets')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('kind', 'ARTICLE_COVER')
      .attach('file', Buffer.from('not-a-valid-png'), {
        filename: 'broken.png',
        contentType: 'image/png',
      })
      .expect(400)
      .expect((response) => {
        expect(response.body.error.fields.file).toEqual(['INVALID_IMAGE']);
      });
    await request(app.getHttpServer())
      .post('/cms/articles/assets')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('kind', 'ARTICLE_COVER')
      .attach('file', image, {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400)
      .expect((response) => {
        expect(response.body.error.fields.file).toEqual(['UNSUPPORTED_FORMAT']);
      });
    await request(app.getHttpServer())
      .post('/cms/articles/assets')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('kind', 'ARTICLE_COVER')
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), {
        filename: 'too-large.webp',
        contentType: 'image/webp',
      })
      .expect(413);
    expect(
      await prisma.mediaAsset.count({ where: { uploadedById: cmsUserId } }),
    ).toBe(before);
  });

  it.each([
    {
      name: 'missing',
      file: undefined,
      filename: 'missing.png',
      contentType: 'image/png',
      code: 'REQUIRED',
    },
    {
      name: 'unsupported',
      file: Buffer.from('<svg></svg>'),
      filename: 'image.svg',
      contentType: 'image/svg+xml',
      code: 'UNSUPPORTED_FORMAT',
    },
    {
      name: 'corrupt',
      file: Buffer.from('not-a-valid-png'),
      filename: 'broken.png',
      contentType: 'image/png',
      code: 'INVALID_IMAGE',
    },
  ])('reports $name banner images on the image field', async (input) => {
    const beforeMedia = await prisma.mediaAsset.count({
      where: { uploadedById: cmsUserId },
    });
    const beforeBanners = await prisma.articleBanner.count({
      where: { createdById: cmsUserId },
    });
    const beforeObjects = storage.objects.size;
    const upload = request(app.getHttpServer())
      .post('/cms/banners')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('title', 'Banner validation')
      .field('description', 'This banner must not be created.');
    if (input.file) {
      upload.attach('image', input.file, {
        filename: input.filename,
        contentType: input.contentType,
      });
    }
    const response = await upload.expect(400);
    expect(response.body.request_id).toBe(response.headers['x-request-id']);
    expect(response.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Payload Validation Failed',
      fields: { image: [input.code] },
    });
    expect(
      await prisma.mediaAsset.count({ where: { uploadedById: cmsUserId } }),
    ).toBe(beforeMedia);
    expect(
      await prisma.articleBanner.count({ where: { createdById: cmsUserId } }),
    ).toBe(beforeBanners);
    expect(storage.objects.size).toBe(beforeObjects);
  });

  it('does not create media when object storage fails', async () => {
    const before = await prisma.mediaAsset.count({
      where: { uploadedById: cmsUserId },
    });
    storage.failNextPut = true;
    await request(app.getHttpServer())
      .post('/cms/articles/assets')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('kind', 'ARTICLE_COVER')
      .attach('file', image, {
        filename: 'cover.webp',
        contentType: 'image/webp',
      })
      .expect(500);
    expect(
      await prisma.mediaAsset.count({ where: { uploadedById: cmsUserId } }),
    ).toBe(before);
  });

  it('creates and lists unique categories and tags', async () => {
    const categoryName = `Dokumen ${randomUUID()}`;
    const category = await createCategory(categoryName);
    const tag = await createTag(`Ekspor ${randomUUID()}`);
    expect(category).toEqual({
      id: expect.any(String),
      name: categoryName,
      slug: expect.any(String),
    });
    expect(category.slug).toMatch(/^dokumen-/);
    expect(tag.slug).toMatch(/^ekspor-/);

    await request(app.getHttpServer())
      .post('/cms/categories')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({
        name: `  ${categoryName.toLocaleUpperCase('id-ID').replace(/ /g, '   ')}  `,
      })
      .expect(409);
    const categories = await request(app.getHttpServer())
      .get('/cms/categories')
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(200);
    const tags = await request(app.getHttpServer())
      .get('/cms/tags')
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(200);
    expect(categories.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: category.id })]),
    );
    expect(tags.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: tag.id })]),
    );
  });

  it('renames and deletes unused categories and tags', async () => {
    for (const resource of ['categories', 'tags'] as const) {
      const created = await request(app.getHttpServer())
        .post(`/cms/${resource}`)
        .set('Authorization', `Bearer ${cmsToken}`)
        .send({ name: `Ubah ${resource} ${randomUUID()}` })
        .expect(201);
      const id = created.body.data.id as string;

      const renamed = await request(app.getHttpServer())
        .put(`/cms/${resource}/${id}`)
        .set('Authorization', `Bearer ${cmsToken}`)
        .send({ name: `Nama baru ${resource}` })
        .expect(200);
      expect(renamed.body.data).toMatchObject({
        id,
        name: `Nama baru ${resource}`,
        slug: expect.stringMatching(/^nama-baru-/),
      });

      await request(app.getHttpServer())
        .put(`/cms/${resource}/${randomUUID()}`)
        .set('Authorization', `Bearer ${cmsToken}`)
        .send({ name: 'Tidak ada' })
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/cms/${resource}/${id}`)
        .set('Authorization', `Bearer ${cmsToken}`)
        .expect(204);
      await request(app.getHttpServer())
        .delete(`/cms/${resource}/${id}`)
        .set('Authorization', `Bearer ${cmsToken}`)
        .expect(404);
    }
  });

  it('refuses to delete a tag used by an article', async () => {
    const tag = await createTag();
    const category = await createCategory();
    const cover = await uploadAsset('ARTICLE_COVER');
    const banner = await createBanner();
    const article = await prisma.article.create({
      data: {
        slug: `tag-in-use-${randomUUID()}`,
        title: 'Artikel memakai tag',
        metaDescription: 'Tag ini masih dipakai.',
        coverMediaId: cover.id,
        coverImageAlt: 'Cover',
        bodyHtml: '<p>Isi.</p>',
        keyPoints: ['Poin'],
        categoryId: category.id,
        bannerId: banner.id,
        authorId: cmsUserId,
        tags: { create: [{ tagId: tag.id }] },
      },
    });
    await request(app.getHttpServer())
      .delete(`/cms/tags/${tag.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(409)
      .expect((response) => {
        expect(response.body.error.code).toBe('TAG_IN_USE');
      });
    expect(
      await prisma.articleTag.findUnique({ where: { id: tag.id } }),
    ).not.toBeNull();
    await prisma.article.delete({ where: { id: article.id } });
  });

  it('creates a reusable banner with its image in the banner object path', async () => {
    const banner = await createBanner();
    expect(banner).toMatchObject({
      isDefault: false,
      mobileImage: null,
      mobileImageAlt: null,
      linkUrl: null,
    });
    expect(banner.image.url).toMatch(
      /^https:\/\/cdn\.example\.test\/articles\/test\/banners\/[\w-]+\.webp$/,
    );
    const stored = await prisma.articleBanner.findUniqueOrThrow({
      where: { id: banner.id },
      include: { image: true },
    });
    expect(stored.imageMediaId).toBe(banner.image.id);
    expect(stored.image.kind).toBe(MediaKind.BANNER_ILLUSTRATION);

    const listed = await request(app.getHttpServer())
      .get('/cms/banners')
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(200);
    expect(listed.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: banner.id })]),
    );
  });

  it('edits banner text and replaces its image only when a new image is sent', async () => {
    const banner = await createBanner();
    const before = await prisma.articleBanner.findUniqueOrThrow({
      where: { id: banner.id },
      include: { image: true },
    });
    const oldImage = before.image;

    const textOnly = await request(app.getHttpServer())
      .put(`/cms/banners/${banner.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('title', '  Banner diubah  ')
      .field('description', 'Deskripsi baru banner.')
      .expect(200);
    expect(textOnly.body.data).toMatchObject({
      id: banner.id,
      title: 'Banner diubah',
      description: 'Deskripsi baru banner.',
      image: { id: banner.image.id },
    });

    const removedBefore = storage.removed.length;
    const withImage = await request(app.getHttpServer())
      .put(`/cms/banners/${banner.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('title', 'Banner dengan gambar baru')
      .field('description', 'Gambar banner diganti.')
      .attach('image', image, {
        filename: 'new.webp',
        contentType: 'image/webp',
      })
      .expect(200);
    expect(withImage.body.data.image.id).not.toBe(banner.image.id);
    expect(withImage.body.data.image.url).toMatch(
      /^https:\/\/cdn\.example\.test\/articles\/test\/banners\/[\w-]+\.webp$/,
    );
    expect(
      await prisma.mediaAsset.findUnique({ where: { id: oldImage.id } }),
    ).toBeNull();
    expect(storage.removed.slice(removedBefore)).toEqual([oldImage.objectKey]);

    await request(app.getHttpServer())
      .put(`/cms/banners/${randomUUID()}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('title', 'Tidak ada')
      .field('description', 'Tidak ada')
      .expect(404);
    await request(app.getHttpServer())
      .put(`/cms/banners/${banner.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('description', 'Judul kosong')
      .expect(400);
    await request(app.getHttpServer())
      .put(`/cms/banners/${banner.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .field('title', 'Tanpa izin')
      .field('description', 'Tanpa izin')
      .expect(403);
  });

  it('stores both banner images using existing media metadata and storage paths', async () => {
    const { body } = await withMobile(
      bannerForm().attach('image', image, webp),
    ).expect(201);
    const banner = body.data;
    const stored = await prisma.articleBanner.findUniqueOrThrow({
      where: { id: banner.id },
      include: { image: true, mobileImage: true },
    });
    expect(stored.mobileImageAlt).toBe('Ilustrasi pengiriman');
    expect(banner.mobileImageAlt).toBe(stored.mobileImageAlt);
    expect(stored.mobileImageMediaId).not.toBe(stored.imageMediaId);
    for (const [asset, response] of [
      [stored.image, banner.image],
      [stored.mobileImage!, banner.mobileImage],
    ] as const) {
      expect(asset.objectKey).toMatch(
        /^articles\/test\/banners\/[a-f\d-]{36}\.webp$/,
      );
      expect(asset.uploadedById).toBe(cmsUserId);
      expect(storage.objects.get(asset.objectKey)).toEqual(image);
      expect(response).toEqual({
        id: asset.id,
        kind: 'BANNER_ILLUSTRATION',
        url: `https://cdn.example.test/${asset.objectKey}`,
        mimeType: 'image/webp',
        sizeBytes: image.length,
        width: 32,
        height: 24,
      });
    }
    const listed = await request(app.getHttpServer())
      .get('/cms/banners')
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(200);
    expect(listed.body.data).toContainEqual(banner);

    const oldRemovals = storage.removed.length;
    await request(app.getHttpServer())
      .delete(`/cms/articles/assets/${stored.mobileImageMediaId}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('MEDIA_IN_USE'));
    await expect(
      prisma.mediaAsset.delete({ where: { id: stored.mobileImageMediaId! } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await request(app.getHttpServer())
      .delete(`/cms/banners/${banner.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(204);
    expect(storage.removed).toHaveLength(oldRemovals);
    expect(storage.objects.has(stored.mobileImage!.objectKey)).toBe(true);
    expect(storage.objects.has(stored.image.objectKey)).toBe(true);
  });

  it('adds, replaces, edits alt, and detaches mobile independently of desktop', async () => {
    const { id, image: originalDesktop } = await createBanner();
    const added = (await withMobile(bannerForm(id)).expect(200)).body.data;
    expect(added.image).toEqual(originalDesktop);
    expect((await bannerForm(id).expect(200)).body.data).toEqual(added);
    expect(
      (await bannerForm(id).field('removeMobileImage', 'false').expect(200))
        .body.data,
    ).toEqual(added);
    const desktop = (
      await bannerForm(id).attach('image', image, webp).expect(200)
    ).body.data;
    expect(desktop.image.id).not.toBe(originalDesktop.id);
    expect(desktop.mobileImage).toEqual(added.mobileImage);
    const altOnly = (
      await bannerForm(id).field('mobileImageAlt', '  Alt baru  ').expect(200)
    ).body.data;
    expect(altOnly).toEqual({ ...desktop, mobileImageAlt: 'Alt baru' });
    const replaced = (await withMobile(bannerForm(id), 'Pengganti').expect(200))
      .body.data;
    expect(replaced.image).toEqual(desktop.image);
    expect(replaced.mobileImage.id).not.toBe(added.mobileImage.id);
    expect(replaced.mobileImageAlt).toBe('Pengganti');
    expect(
      await prisma.mediaAsset.findUnique({
        where: { id: added.mobileImage.id },
      }),
    ).toBeNull();
    for (let i = 0; i < 2; i++) {
      const removed = (
        await bannerForm(id).field('removeMobileImage', 'true').expect(200)
      ).body.data;
      expect(removed).toEqual({
        ...replaced,
        mobileImage: null,
        mobileImageAlt: null,
      });
    }
    expect(
      await prisma.mediaAsset.findUnique({
        where: { id: replaced.mobileImage.id },
      }),
    ).toBeNull();
  });

  it('stores trimmed per-banner destinations and accepts the full Unicode multipart boundary', async () => {
    const destinations = [
      [' \t ', null],
      [
        ' http://example.test/?ref=banner#contact ',
        'http://example.test/?ref=banner#contact',
      ],
      ['/layanan?ref=banner#kontak', '/layanan?ref=banner#kontak'],
      [
        'https://wa.me/621234?text=Halo%20ETH',
        'https://wa.me/621234?text=Halo%20ETH',
      ],
    ] as const;
    const banners = [];
    for (const [input, expected] of destinations) {
      const { body } = await bannerForm()
        .field('linkUrl', input)
        .attach('image', image, webp)
        .expect(201);
      expect(body.data.linkUrl).toBe(expected);
      banners.push(body.data);
    }
    const linkUrl = `/${'🛳'.repeat(2047)}`;
    const { body } = await withMobile(
      bannerForm(banners[0].id)
        .field('linkUrl', linkUrl)
        .field('removeMobileImage', 'false')
        .attach('image', image, webp),
    ).expect(200);
    expect(body.data).toMatchObject({
      linkUrl,
      mobileImage: expect.any(Object),
    });
    const listed = await request(app.getHttpServer())
      .get('/cms/banners')
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(200);
    expect(listed.body.data).toEqual(
      expect.arrayContaining([body.data, ...banners.slice(1)]),
    );
  });

  it('replaces and clears just the link without touching storage or media', async () => {
    const original = (
      await withMobile(
        bannerForm().field('linkUrl', '/lama').attach('image', image, webp),
      ).expect(201)
    ).body.data;
    const put = vi.spyOn(storage, 'put');
    const remove = vi.spyOn(storage, 'remove');
    try {
      for (const [input, expected] of [
        [undefined, '/lama'],
        [' /baru?ref=banner#kontak ', '/baru?ref=banner#kontak'],
        ['   ', null],
      ] as const) {
        const form = bannerForm(original.id);
        if (input !== undefined) form.field('linkUrl', input);
        const { body } = await form.expect(200);
        expect(body.data).toEqual({ ...original, linkUrl: expected });
      }
      expect(put).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    } finally {
      put.mockRestore();
      remove.mockRestore();
    }
  });

  it('preserves the link on desktop replacement, mobile replacement and removal', async () => {
    const linkUrl = '/tetap';
    const {
      body: {
        data: { id },
      },
    } = await withMobile(
      bannerForm().field('linkUrl', linkUrl).attach('image', image, webp),
    ).expect(201);
    for (const form of [
      () => bannerForm(id).attach('image', image, webp),
      () => withMobile(bannerForm(id)),
      () => bannerForm(id).field('removeMobileImage', 'true'),
    ]) {
      expect((await form().expect(200)).body.data.linkUrl).toBe(linkUrl);
    }
  });

  it('rejects invalid or ambiguous destinations without storage writes or partial updates', async () => {
    const {
      body: {
        data: { id },
      },
    } = await bannerForm()
      .field('linkUrl', '/lama')
      .attach('image', image, webp)
      .expect(201);
    const where = { id };
    const before = await prisma.articleBanner.findUniqueOrThrow({ where });
    const put = vi.spyOn(storage, 'put');
    const remove = vi.spyOn(storage, 'remove');
    const invalid = async (form: request.Test, field: string, code: string) => {
      const { body } = await form.expect(400);
      expect(body.error).toMatchObject({
        code: 'VALIDATION_ERROR',
        fields: { [field]: expect.arrayContaining([code]) },
      });
    };
    try {
      for (const url of [
        'null',
        'undefined',
        'javascript:alert(1)',
        'ftp://example.test',
        '//example.test',
        '/a\\b',
        '/a b',
        '/a\tb',
        '/a\u0000b',
        '/a%ZZ',
        '/a%',
        'https:///example.test',
        'https://[broken',
        '\n/path',
      ]) {
        await invalid(
          bannerForm(id).field('linkUrl', url).attach('image', image, webp),
          'linkUrl',
          'INVALID_FORMAT',
        );
      }
      await invalid(
        bannerForm()
          .field('linkUrl', '//example.test')
          .attach('image', image, webp),
        'linkUrl',
        'INVALID_FORMAT',
      );
      await invalid(
        bannerForm(id).field('linkUrl', `/${'x'.repeat(2048)}`),
        'linkUrl',
        'MAX_LENGTH',
      );
      await invalid(
        bannerForm(id).field('linkUrl', `/${'a\uFE0F'.repeat(1024)}`),
        'linkUrl',
        'MAX_LENGTH',
      );
      await invalid(
        bannerForm(id).field('linkUrl', `/${'🛳'.repeat(2048)}`),
        'linkUrl',
        'MAX_LENGTH',
      );
      await invalid(
        bannerForm(id).field('linkUrl', '/a').field('linkUrl', '/b'),
        'linkUrl',
        'INVALID_TYPE',
      );
      for (const field of [
        'target',
        'rel',
        'nofollow',
        'openInNewTab',
        'constructor',
      ]) {
        await invalid(
          bannerForm(id).field(field, 'value'),
          field,
          'UNKNOWN_FIELD',
        );
      }
      for (const [linkUrl, code] of [
        [null, 'REQUIRED'],
        [['/a'], 'INVALID_TYPE'],
      ] as const) {
        await invalid(
          request(app.getHttpServer())
            .put(`/cms/banners/${id}`)
            .set('Authorization', `Bearer ${cmsToken}`)
            .send({ title: 'Changed', description: 'Changed', linkUrl }),
          'linkUrl',
          code,
        );
      }
      expect(await prisma.articleBanner.findUnique({ where })).toEqual(before);
      expect(put).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    } finally {
      put.mockRestore();
      remove.mockRestore();
    }
  });

  it('rejects invalid mobile multipart without making any storage write', async () => {
    const { id } = await createBanner();
    const put = vi.spyOn(storage, 'put');
    try {
      const invalid = async (form: request.Test, field: string) => {
        const { body } = await form.expect(400);
        expect(body.error.fields[field]).toBeDefined();
      };
      const create = () => bannerForm().attach('image', image, webp);
      await invalid(
        create().attach('mobileImage', image, webp),
        'mobileImageAlt',
      );
      await invalid(withMobile(create(), '   '), 'mobileImageAlt');
      await invalid(withMobile(create(), 'x'.repeat(301)), 'mobileImageAlt');
      await invalid(
        create().field('mobileImageAlt', 'Tanpa file'),
        'mobileImageAlt',
      );
      await invalid(
        create().field('removeMobileImage', 'false'),
        'removeMobileImage',
      );
      await invalid(
        bannerForm(id).field('mobileImageAlt', 'Tanpa file'),
        'mobileImageAlt',
      );
      await invalid(
        bannerForm(id).field('removeMobileImage', '1'),
        'removeMobileImage',
      );
      await invalid(
        bannerForm(id)
          .field('removeMobileImage', 'true')
          .field('removeMobileImage', 'false'),
        'removeMobileImage',
      );
      await invalid(
        withMobile(bannerForm(id).field('removeMobileImage', 'true')),
        'mobileImage',
      );
      await invalid(
        bannerForm(id)
          .field('removeMobileImage', 'true')
          .field('mobileImageAlt', 'Alt'),
        'mobileImageAlt',
      );
      const withFile = (buffer: Buffer, options = webp) =>
        create()
          .field('mobileImageAlt', 'Gambar')
          .attach('mobileImage', buffer, options);
      await invalid(withFile(Buffer.from('not an image')), 'mobileImage');
      await invalid(
        withFile(image, { filename: 'banner.png', contentType: 'image/png' }),
        'mobileImage',
      );
      const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);
      for (const [field, form] of [
        ['image', () => bannerForm().attach('image', oversized, webp)],
        ['mobileImage', () => withFile(oversized)],
      ] as const) {
        const { body } = await form().expect(413);
        expect(body).toEqual({
          request_id: expect.any(String),
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'File too large',
            fields: { [field]: ['MAX_SIZE'] },
          },
        });
      }
      await withMobile(bannerForm(id))
        .attach('mobileImage', image, webp)
        .expect(400);
      await withMobile(create()).attach('mobileImage', image, webp).expect(400);
      expect(put).not.toHaveBeenCalled();
    } finally {
      put.mockRestore();
    }
  });

  it('compensates partial uploads and a failed database write, but not postcommit cleanup failures', async () => {
    const original = (
      await withMobile(bannerForm().attach('image', image, webp)).expect(201)
    ).body.data;
    const stored = await prisma.articleBanner.findUniqueOrThrow({
      where: { id: original.id },
      include: { image: true, mobileImage: true },
    });
    const before = [...storage.objects.keys()];
    const count = await prisma.mediaAsset.count();
    const realPut = storage.put.bind(storage);
    const put = vi
      .spyOn(storage, 'put')
      .mockImplementationOnce(realPut)
      .mockRejectedValueOnce(new Error('Second upload failed'));
    const update = () =>
      withMobile(bannerForm(original.id).attach('image', image, webp));
    try {
      await update().expect(500);
      expect(put).toHaveBeenCalledTimes(2);
      expect(storage.removed.at(-1)).toBe(put.mock.calls[0][0]);
    } finally {
      put.mockRestore();
    }
    expect([...storage.objects.keys()]).toEqual(before);
    // Fail a real PostgreSQL write after both new MediaAsset rows were inserted.
    await prisma.$executeRaw`ALTER TABLE "ArticleBanner" ADD CONSTRAINT "test_reject_banner_title" CHECK (title <> 'Reject banner write')`;
    try {
      const failed = request(app.getHttpServer())
        .put(`/cms/banners/${original.id}`)
        .set('Authorization', `Bearer ${cmsToken}`)
        .field('title', 'Reject banner write')
        .field('description', 'Fixture')
        .attach('image', image, webp);
      await withMobile(failed).expect(500);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "ArticleBanner" DROP CONSTRAINT "test_reject_banner_title"`;
    }
    expect(await prisma.mediaAsset.count()).toBe(count);
    expect([...storage.objects.keys()]).toEqual(before);
    expect(
      await prisma.articleBanner.findUnique({
        where: { id: original.id },
        include: { image: true, mobileImage: true },
      }),
    ).toEqual(stored);

    const remove = vi
      .spyOn(storage, 'remove')
      .mockRejectedValue(new Error('Cleanup failed'));
    try {
      const { body } = await update().expect(200);
      const updated = await prisma.articleBanner.findUniqueOrThrow({
        where: { id: original.id },
        include: { image: true, mobileImage: true },
      });
      expect(remove.mock.calls.map(([key]) => key).sort()).toEqual(
        [stored.image.objectKey, stored.mobileImage!.objectKey].sort(),
      );
      expect(updated.mobileImageMediaId).toBe(body.data.mobileImage.id);
      expect(storage.objects.has(updated.image.objectKey)).toBe(true);
      expect(storage.objects.has(updated.mobileImage!.objectKey)).toBe(true);
    } finally {
      remove.mockRestore();
    }
  });

  it('serializes concurrent replacements and keeps exactly the active mobile object', async () => {
    const original = (
      await withMobile(bannerForm().attach('image', image, webp)).expect(201)
    ).body.data;
    const oldKey = (
      await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: original.mobileImage.id },
      })
    ).objectKey;
    let firstUploaded!: () => void;
    let secondUploaded!: () => void;
    const firstPut = new Promise<void>((resolve) => {
      firstUploaded = resolve;
    });
    const secondPut = new Promise<void>((resolve) => {
      secondUploaded = resolve;
    });
    const realPut = storage.put.bind(storage);
    const put = vi
      .spyOn(storage, 'put')
      .mockImplementationOnce(async (key, buffer) => {
        await realPut(key, buffer);
        firstUploaded();
        await secondPut;
      })
      .mockImplementationOnce(async (key, buffer) => {
        try {
          await realPut(key, buffer);
        } finally {
          secondUploaded();
        }
      });
    try {
      const first = withMobile(bannerForm(original.id), 'Satu')
        .expect(200)
        .then((response) => response);
      await Promise.race([firstPut, first]);
      const second = withMobile(
        bannerForm(original.id).field('linkUrl', '/concurrent'),
        'Dua',
      ).expect(200);
      const results = await Promise.all([first, second]);
      const current = await prisma.articleBanner.findUniqueOrThrow({
        where: { id: original.id },
        include: { mobileImage: true },
      });
      expect(results.map(({ body }) => body.data.mobileImage.id)).toContain(
        current.mobileImageMediaId,
      );
      expect(current.imageMediaId).toBe(original.image.id);
      expect(current.linkUrl).toBe('/concurrent');
      expect(storage.objects.has(oldKey)).toBe(false);
      expect(
        put.mock.calls
          .map(([key]) => key)
          .filter((key) => storage.objects.has(key)),
      ).toEqual([current.mobileImage!.objectKey]);
    } finally {
      put.mockRestore();
    }
  });

  it('resolves current banner media and link in all readers without rewriting articles or drafts', async () => {
    const banner = (
      await withMobile(
        bannerForm().field('linkUrl', '/lama').attach('image', image, webp),
      ).expect(201)
    ).body.data;
    const category = await createCategory();
    const cover = await uploadAsset('ARTICLE_COVER');
    const http = request(app.getHttpServer());
    const auth = { Authorization: `Bearer ${cmsToken}` };
    const input = {
      title: 'Panduan banner mobile',
      slug: `mobile-banner-${randomUUID()}`,
      metaDescription: 'Keterangan artikel banner mobile.',
      bodyHtml: '<p>Isi artikel.</p>',
      keyPoints: ['Info penting'],
      coverMediaId: cover.id,
      coverImageAlt: 'Gambar cover',
      categoryId: category.id,
      bannerId: banner.id,
      tagIds: [],
    };
    const created = (
      await http.post('/cms/articles').set(auth).send(input).expect(201)
    ).body.data;
    expect(created.banner).toEqual(banner);
    const updated = (
      await http
        .put(`/cms/articles/${created.id}`)
        .set(auth)
        .send({ ...input, title: 'Panduan banner terbaru' })
        .expect(200)
    ).body.data;
    expect(updated.banner).toEqual(banner);
    const scheduled = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({
          ...input,
          slug: `scheduled-${randomUUID()}`,
          scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
        })
        .expect(201)
    ).body.data;
    expect(scheduled.banner).toEqual(banner);
    await http.get(`/articles/${scheduled.slug}`).expect(404);
    const second = (
      await http
        .post('/cms/articles')
        .set(auth)
        .send({ ...input, slug: `shared-banner-${randomUUID()}` })
        .expect(201)
    ).body.data;
    const draft = (
      await http
        .post('/cms/article-drafts')
        .set(auth)
        .send({ ...input, slug: `draft-${randomUUID()}` })
        .expect(201)
    ).body.data;
    const where = { bannerId: banner.id };
    const orderBy = { id: 'asc' } as const;
    const stored = await prisma.article.findMany({ where, orderBy });
    const storedDraft = await prisma.articleDraft.findUniqueOrThrow({
      where: { id: draft.id },
    });
    const current = (
      await withMobile(
        bannerForm(banner.id).field('linkUrl', '/terkini'),
        'Ilustrasi terkini',
      ).expect(200)
    ).body.data;
    expect(current.linkUrl).toBe('/terkini');
    expect(await prisma.article.findMany({ where, orderBy })).toEqual(stored);
    const persistedDraft = await prisma.articleDraft.findUniqueOrThrow({
      where: { id: draft.id },
    });
    expect(persistedDraft).toEqual(storedDraft);
    expect(persistedDraft.payload).toMatchObject({ bannerId: banner.id });
    expect(persistedDraft.payload).not.toHaveProperty('banner');
    expect(persistedDraft.payload).not.toHaveProperty('mobileImage');
    expect(persistedDraft.payload).not.toHaveProperty('linkUrl');
    for (const slug of [created.slug, second.slug]) {
      expect(
        (await http.get(`/articles/${slug}`).expect(200)).body.data.banner,
      ).toEqual(current);
    }
    expect(
      (await http.get(`/cms/articles/${scheduled.id}`).set(auth).expect(200))
        .body.data,
    ).toMatchObject({ status: 'SCHEDULED', banner: current });
    expect(
      (await http.get(`/cms/article-drafts/${draft.id}`).set(auth).expect(200))
        .body.data.payload.banner,
    ).toEqual(current);
    expect(
      (
        await http
          .get('/cms/articles')
          .query({ q: input.title })
          .set(auth)
          .expect(200)
      ).body.data.items,
    ).toContainEqual(
      expect.objectContaining({ id: draft.id, banner: current }),
    );
    expect(
      (
        await http
          .post(`/cms/article-drafts/${draft.id}/publish`)
          .set(auth)
          .send({ version: 1 })
          .expect(200)
      ).body.data.banner,
    ).toEqual(current);
    await http.delete(`/cms/banners/${banner.id}`).set(auth).expect(409);
  });

  it('deletes an unused banner and refuses banners used by articles', async () => {
    const unused = await createBanner();
    await request(app.getHttpServer())
      .delete(`/cms/banners/${unused.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(204);
    expect(
      await prisma.articleBanner.findUnique({ where: { id: unused.id } }),
    ).toBeNull();
    await request(app.getHttpServer())
      .delete(`/cms/banners/${unused.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(404);

    const category = await createCategory();
    const cover = await uploadAsset('ARTICLE_COVER');
    const used = await createBanner();
    await prisma.article.create({
      data: {
        slug: `banner-in-use-${randomUUID()}`,
        title: 'Artikel memakai banner',
        metaDescription: 'Banner ini masih dipakai.',
        coverMediaId: cover.id,
        coverImageAlt: 'Cover',
        bodyHtml: '<p>Isi.</p>',
        keyPoints: ['Poin'],
        categoryId: category.id,
        bannerId: used.id,
        authorId: cmsUserId,
      },
    });
    await request(app.getHttpServer())
      .delete(`/cms/banners/${used.id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(409)
      .expect((response) => {
        expect(response.body.error.code).toBe('BANNER_IN_USE');
      });
    expect(
      await prisma.articleBanner.findUnique({ where: { id: used.id } }),
    ).not.toBeNull();
  });

  it('removes an uploaded banner object when its database transaction fails', async () => {
    const transaction = vi
      .spyOn(prisma, '$transaction')
      .mockRejectedValueOnce(new Error('Fake database failure'));
    const beforeRemoved = storage.removed.length;
    await request(app.getHttpServer())
      .post('/cms/banners')
      .set('Authorization', `Bearer ${cmsToken}`)
      .field('title', 'Banner gagal')
      .field('description', 'Transaksi database sengaja digagalkan.')
      .attach('image', image, {
        filename: 'banner.webp',
        contentType: 'image/webp',
      })
      .expect(500);
    expect(storage.removed).toHaveLength(beforeRemoved + 1);
    transaction.mockRestore();
  });

  it('creates and publishes an article with verified media and relations', async () => {
    const category = await createCategory();
    const tag = await createTag();
    const cover = await uploadAsset('ARTICLE_COVER');
    const body = await uploadAsset('ARTICLE_BODY');
    const banner = await createBanner();
    await prisma.articleBanner.update({
      where: { id: banner.id },
      data: { isDefault: true },
    });
    const slug = `article-${randomUUID()}`;
    const input = {
      title: '  Mengenal   Cargo Manifest  ',
      slug,
      metaDescription: 'Penjelasan cargo manifest untuk ekspor dan impor.',
      seoTitle: '  Panduan dokumen Cargo Manifest  ',
      seoDescription:
        '  Pahami dokumen manifest untuk pengiriman internasional.  ',
      seoKeywords: ['  cargo manifest  ', 'dokumen ekspor'],
      coverMediaId: cover.id,
      coverImageAlt: 'Ilustrasi cargo manifest',
      bodyHtml: `<p>Isi artikel.</p><h2>Pengertian</h2><p><strong>Penting</strong></p><ul><li><p>Poin bullet</p></li></ul><ol><li><p>Poin nomor</p></li></ol><table><tbody><tr><th><p>Judul kolom</p></th><th><p>Nilai</p></th></tr><tr><td><p>Biaya</p></td><td><p>100</p></td></tr></tbody></table><p style="text-align: center"><a href="https://example.com/docs">Dokumen resmi</a></p><h2 style="text-align: right">Heading kanan</h2><p style="text-align: left"><a href="/layanan">Layanan</a></p><p style="text-align: justify">Paragraf rata kiri kanan.</p><img data-media-id="${body.id}" alt="Ilustrasi isi">`,
      keyPoints: ['Dokumen mencatat rincian muatan.'],
      categoryId: category.id,
      tagIds: [tag.id],
    };
    const linkedinUrl = 'https://example.test/existing-author-profile';
    await prisma.authorProfile.update({
      where: { userId: cmsUserId },
      data: { linkedinUrl },
    });
    let response: request.Response;
    try {
      response = await request(app.getHttpServer())
        .post('/cms/articles')
        .set('Authorization', `Bearer ${cmsToken}`)
        .send(input)
        .expect(201);
    } finally {
      await prisma.authorProfile.update({
        where: { userId: cmsUserId },
        data: { linkedinUrl: 'https://www.linkedin.com/in/cms-writer/' },
      });
    }
    expect(response.body.data).toMatchObject({
      slug,
      title: 'Mengenal   Cargo Manifest',
      metaDescription: input.metaDescription,
      seoTitle: 'Panduan dokumen Cargo Manifest',
      seoDescription: 'Pahami dokumen manifest untuk pengiriman internasional.',
      seoKeywords: ['cargo manifest', 'dokumen ekspor'],
      banner: { id: banner.id },
      author: { id: cmsUserId, name: 'CMS Writer', linkedinUrl },
      cover: { id: cover.id, kind: 'ARTICLE_COVER' },
      category: { id: category.id },
      tags: [{ id: tag.id }],
    });
    expect(response.body.data.author).not.toHaveProperty('passwordHash');
    expect(response.body.data.cover).not.toHaveProperty('objectKey');
    expect(response.body.data.banner).not.toHaveProperty('createdById');
    expect(response.body.data.banner.image).not.toHaveProperty('objectKey');
    expect(response.body.data.category).not.toHaveProperty('normalizedName');
    expect(response.body.data.tags[0]).not.toHaveProperty('normalizedName');
    const stored = await prisma.article.findUniqueOrThrow({ where: { slug } });
    expect(stored.authorId).toBe(cmsUserId);
    expect(stored.bannerId).toBe(banner.id);
    expect(stored.seoTitle).toBe('Panduan dokumen Cargo Manifest');
    expect(stored.seoDescription).toBe(
      'Pahami dokumen manifest untuk pengiriman internasional.',
    );
    expect(stored.seoKeywords).toEqual(['cargo manifest', 'dokumen ekspor']);
    expect(stored.bodyHtml).toContain(body.url);
    expect(stored.bodyHtml).toContain('loading="lazy"');
    expect(stored.bodyHtml).toContain('<ul><li><p>Poin bullet</p></li></ul>');
    expect(stored.bodyHtml).toContain('<ol><li><p>Poin nomor</p></li></ol>');
    expect(stored.bodyHtml).toContain(
      '<table><tbody><tr><th><p>Judul kolom</p></th>',
    );
    expect(stored.bodyHtml).toContain('style="text-align:center"');
    expect(stored.bodyHtml).toContain('style="text-align:right"');
    expect(stored.bodyHtml).toContain('style="text-align:left"');
    expect(stored.bodyHtml).toContain('style="text-align:justify"');
    expect(stored.bodyHtml).toContain(
      'href="https://example.com/docs" target="_blank" rel="noopener noreferrer"',
    );
    expect(stored.bodyHtml).toContain(
      'href="/layanan" target="_blank" rel="noopener noreferrer"',
    );

    await request(app.getHttpServer())
      .get('/articles')
      .query({ category: category.slug })
      .expect(200)
      .expect((listed) => {
        expect(listed.body.data.items).toEqual([
          expect.objectContaining({ id: stored.id, slug }),
        ]);
      });
    await request(app.getHttpServer())
      .get(`/articles/${slug}`)
      .expect(200)
      .expect((published) => {
        expect(published.body.data.bodyHtml).toBe(stored.bodyHtml);
        expect(published.body.data.id).toBe(stored.id);
        expect(published.body.data).toMatchObject({
          seoTitle: stored.seoTitle,
          seoDescription: stored.seoDescription,
          seoKeywords: stored.seoKeywords,
        });
      });

    await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send(input)
      .expect(409)
      .expect((duplicate) => {
        expect(duplicate.body.error.code).toBe('ARTICLE_SLUG_CONFLICT');
      });
    await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({
        ...input,
        slug: `wrong-media-${randomUUID()}`,
        coverMediaId: body.id,
      })
      .expect(400)
      .expect((invalid) => {
        expect(invalid.body.error.fields.coverMediaId).toEqual([
          'INVALID_REFERENCE',
        ]);
      });
    await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({
        ...input,
        slug: `unsafe-html-${randomUUID()}`,
        bodyHtml: '<script>alert(1)</script><p>Isi</p>',
      })
      .expect(400)
      .expect((invalid) => {
        expect(invalid.body.error.fields.bodyHtml).toEqual([
          'UNSUPPORTED_HTML',
        ]);
      });

    for (const [suffix, bodyHtml] of [
      ['unsafe-link', '<p><a href="javascript:alert(1)">Klik</a></p>'],
      ['missing-link', '<p><a>Klik</a></p>'],
      ['unsafe-style', '<p style="text-align: center; color: red">Isi</p>'],
      ['unsupported-align', '<p style="text-align: start">Isi</p>'],
      ['unsafe-event', '<p onclick="alert(1)">Isi</p>'],
    ]) {
      await request(app.getHttpServer())
        .post('/cms/articles')
        .set('Authorization', `Bearer ${cmsToken}`)
        .send({ ...input, slug: `${suffix}-${randomUUID()}`, bodyHtml })
        .expect(400)
        .expect((invalid) => {
          expect(invalid.body.error.fields.bodyHtml).toEqual([
            'UNSUPPORTED_HTML',
          ]);
        });
    }

    await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({ ...input, slug: `blank-seo-${randomUUID()}`, seoTitle: '   ' })
      .expect(400)
      .expect((invalid) => {
        expect(invalid.body.error.fields.seoTitle).toEqual(['REQUIRED']);
      });
    await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({
        ...input,
        slug: `blank-keyword-${randomUUID()}`,
        seoKeywords: ['  '],
      })
      .expect(400)
      .expect((invalid) => {
        expect(invalid.body.error.fields.seoKeywords).toEqual(['REQUIRED']);
      });

    await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({
        ...input,
        slug: `article-without-seo-${randomUUID()}`,
        seoTitle: undefined,
        seoDescription: undefined,
        seoKeywords: undefined,
      })
      .expect(201)
      .expect((created) => {
        expect(created.body.data).toMatchObject({
          seoTitle: null,
          seoDescription: null,
          seoKeywords: [],
        });
      });
  });

  it('edits and deletes an authored article', async () => {
    const category = await createCategory();
    const tag = await createTag();
    const cover = await uploadAsset('ARTICLE_COVER');
    const body = await uploadAsset('ARTICLE_BODY');
    const banner = await createBanner();
    const slug = `edit-${randomUUID()}`;
    const input = {
      title: 'Artikel awal',
      slug,
      metaDescription: 'Deskripsi awal artikel.',
      coverMediaId: cover.id,
      coverImageAlt: 'Cover awal',
      bodyHtml: `<p>Isi awal.</p><img data-media-id="${body.id}" alt="Isi">`,
      keyPoints: ['Poin awal'],
      categoryId: category.id,
      tagIds: [tag.id],
      bannerId: banner.id,
    };
    const created = await request(app.getHttpServer())
      .post('/cms/articles')
      .set('Authorization', `Bearer ${cmsToken}`)
      .send(input)
      .expect(201);
    const id = created.body.data.id as string;

    const updated = await request(app.getHttpServer())
      .put(`/cms/articles/${id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({
        ...input,
        title: 'Artikel diubah',
        tagIds: [],
        keyPoints: ['Poin baru'],
      })
      .expect(200);
    expect(updated.body.data).toMatchObject({
      id,
      slug,
      title: 'Artikel diubah',
      keyPoints: ['Poin baru'],
      tags: [],
    });
    const stored = await prisma.article.findUniqueOrThrow({
      where: { id },
      include: { tags: true },
    });
    expect(stored.title).toBe('Artikel diubah');
    expect(stored.tags).toHaveLength(0);

    await request(app.getHttpServer())
      .put(`/cms/articles/${id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({
        ...input,
        seoTitle: 'SEO lama',
        seoKeywords: ['lama'],
      })
      .expect(200);
    const cleared = await request(app.getHttpServer())
      .put(`/cms/articles/${id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({ ...input, seoKeywords: [] })
      .expect(200);
    expect(cleared.body.data).toMatchObject({
      seoTitle: null,
      seoKeywords: [],
    });

    await request(app.getHttpServer())
      .put(`/cms/articles/${randomUUID()}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .send(input)
      .expect(404);
    await request(app.getHttpServer())
      .put(`/cms/articles/${id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .send({ ...input, slug: 'Slug Salah' })
      .expect(400);

    await request(app.getHttpServer())
      .delete(`/cms/articles/${id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(204);
    await request(app.getHttpServer()).get(`/articles/${slug}`).expect(404);
    await request(app.getHttpServer())
      .delete(`/cms/articles/${id}`)
      .set('Authorization', `Bearer ${cmsToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/cms/articles/${id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
  });
});
