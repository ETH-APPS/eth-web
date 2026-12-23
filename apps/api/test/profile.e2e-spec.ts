import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import sharp from 'sharp';
import { AppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';
import { SpacesStorage } from '../src/media/spaces-storage.js';
import { setupApiDocs } from '../src/openapi/setup-api-docs.js';

const path = '/cms/profile';
const prefix = `profile-${randomUUID()}`;
const avatarPrefix = 'avatars/profile-test';
const password = 'profile-test-password';
const initialAuthor = {
  slug: prefix,
  jobTitle: 'Writer',
  bio: 'Initial biography.',
  linkedinUrl: 'https://www.linkedin.com/in/initial-writer/',
};

describe('CMS profile HTTP API', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let userId: string;
  let token: string;
  let withoutProfileId: string;
  let withoutProfileToken: string;
  let forbiddenToken: string;
  let categoryId: string;
  let articleId: string;
  let png: Buffer;
  let initialKey: string;
  const userIds: string[] = [];
  const objects = new Map<string, Buffer>();
  const uploaded: string[] = [];
  const removed: string[] = [];
  let uploadFails = false;
  let removeFails = false;
  let afterUpload: (() => Promise<void>) | undefined;
  const storage = {
    publicUrl: (key: string) => `https://cdn.example.test/${key}`,
    async put(key: string, body: Buffer) {
      uploaded.push(key);
      // A timeout may happen after the provider accepted the object.
      objects.set(key, body);
      if (uploadFails) throw new Error('Synthetic provider failure');
      await afterUpload?.();
    },
    async remove(key: string) {
      removed.push(key);
      if (removeFails) throw new Error('Synthetic delete failure');
      objects.delete(key);
    },
  };

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url || !new URL(url).pathname.endsWith('_test'))
      throw new Error('Requires a disposable *_test database');
    vi.stubEnv('SPACES_AVATAR_PREFIX', avatarPrefix);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SpacesStorage)
      .useValue(storage)
      .compile();
    app = module.createNestApplication();
    await configureLogging(app);
    setupApiDocs(app);
    await app.init();
    prisma = app.get(PrismaService);
    png = await sharp({
      create: { width: 24, height: 24, channels: 3, background: '#336699' },
    })
      .png()
      .toBuffer();
    const passwordHash = await hashPassword(password);
    for (const kind of ['author', 'without-profile', 'forbidden']) {
      const account = await prisma.user.create({
        data: {
          email: `${prefix}-${kind}@example.test`,
          firstName: 'Initial',
          lastName: 'Name',
          role: 'STAFF',
          passwordHash,
          ...(kind !== 'forbidden'
            ? { permissionGrants: { create: { permission: 'CMS_ACCESS' } } }
            : {}),
          ...(kind === 'author'
            ? { authorProfile: { create: initialAuthor } }
            : {}),
        },
      });
      userIds.push(account.id);
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: account.email, password })
        .expect(200);
      expect(login.body.data.user.avatarUrl).toBeNull();
      if (kind === 'author') {
        userId = account.id;
        token = login.body.data.accessToken as string;
      } else if (kind === 'without-profile') {
        withoutProfileId = account.id;
        withoutProfileToken = login.body.data.accessToken as string;
      } else forbiddenToken = login.body.data.accessToken as string;
    }
    initialKey = `${avatarPrefix}/${userId}/initial.png`;

    const category = await prisma.articleCategory.create({
      data: { name: prefix, normalizedName: prefix, slug: prefix },
    });
    categoryId = category.id;
    const media = await prisma.mediaAsset.create({
      data: {
        kind: 'ARTICLE_COVER',
        objectKey: `articles/${prefix}/cover.png`,
        publicUrl: `https://cdn.example.test/articles/${prefix}/cover.png`,
        mimeType: 'image/png',
        sizeBytes: png.length,
        width: 24,
        height: 24,
        uploadedById: userId,
      },
    });
    const banner = await prisma.articleBanner.create({
      data: {
        title: 'Profile test',
        description: 'Profile test',
        imageMediaId: media.id,
        createdById: userId,
      },
    });
    const article = await prisma.article.create({
      data: {
        slug: prefix,
        title: 'Profile test',
        metaDescription: 'Profile test',
        coverMediaId: media.id,
        coverImageAlt: 'Cover',
        bodyHtml: '<p>Content</p>',
        keyPoints: ['Point'],
        categoryId,
        bannerId: banner.id,
        authorId: userId,
        publishedAt: new Date('2020-01-01'),
      },
    });
    articleId = article.id;
    await prisma.$executeRaw`
      CREATE FUNCTION profile_test_reject_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."firstName" = 'Reject transaction test' THEN
          RAISE EXCEPTION 'Synthetic deferred database failure';
        END IF;
        RETURN NEW;
      END $$`;
    await prisma.$executeRaw`
      CREATE CONSTRAINT TRIGGER profile_test_commit_failure AFTER UPDATE ON "User"
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
      EXECUTE FUNCTION profile_test_reject_commit()`;
  });

  beforeEach(async () => {
    uploadFails = false;
    removeFails = false;
    afterUpload = undefined;
    uploaded.length = 0;
    removed.length = 0;
    objects.clear();
    objects.set(initialKey, png);
    await prisma.user.update({
      where: { id: userId },
      data: {
        firstName: 'Initial',
        lastName: 'Name',
        avatarUrl: storage.publicUrl(initialKey),
        avatarObjectKey: initialKey,
      },
    });
    await prisma.authorProfile.upsert({
      where: { userId },
      update: { ...initialAuthor, previousSlugs: [] },
      create: { userId, ...initialAuthor },
    });
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.$executeRaw`DROP TRIGGER IF EXISTS profile_test_commit_failure ON "User"`;
        await prisma.$executeRaw`DROP FUNCTION IF EXISTS profile_test_reject_commit()`;
        await prisma.article.deleteMany({
          where: { authorId: { in: userIds } },
        });
        await prisma.articleBanner.deleteMany({
          where: { createdById: { in: userIds } },
        });
        await prisma.mediaAsset.deleteMany({
          where: { uploadedById: { in: userIds } },
        });
        if (categoryId)
          await prisma.articleCategory.delete({ where: { id: categoryId } });
        await prisma.refreshSession.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } finally {
      await app?.close();
      vi.unstubAllEnvs();
    }
  });

  function patch(profile: unknown, bearer = token) {
    return request(app.getHttpServer())
      .patch(path)
      .auth(bearer, { type: 'bearer' })
      .field('profile', JSON.stringify(profile));
  }
  function attach(profile: unknown = { firstName: 'Updated' }, bearer = token) {
    return patch(profile, bearer).attach('avatar', png, {
      filename: 'avatar.png',
      contentType: 'image/png',
    });
  }
  const account = () =>
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { authorProfile: true },
    });

  it('requires authentication and CMS_ACCESS before uploading', async () => {
    await request(app.getHttpServer())
      .patch(path)
      .field('profile', '{}')
      .expect(401);
    await attach({}, 'invalid-token').expect(401);
    await attach({}, forbiddenToken).expect(403);
    expect(uploaded).toEqual([]);
  });

  it('updates data and avatar together and exposes the new account consistently', async () => {
    const beforeArticle = await prisma.article.findUniqueOrThrow({
      where: { id: articleId },
    });
    const response = await attach({
      firstName: '  Updated  ',
      lastName: null,
      authorProfile: {
        jobTitle: 'Editor',
        bio: 'Updated biography.',
        linkedinUrl: '',
      },
    })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const user = response.body.data;
    expect(response.body.request_id).toBe(response.headers['x-request-id']);
    expect(user).toMatchObject({
      id: userId,
      firstName: 'Updated',
      lastName: null,
      role: 'STAFF',
      permissions: ['CMS_ACCESS'],
      authorProfile: {
        ...initialAuthor,
        jobTitle: 'Editor',
        bio: 'Updated biography.',
        linkedinUrl: '',
      },
    });
    expect(user.avatarUrl).toBe(storage.publicUrl(uploaded[0]!));
    for (const field of [
      'avatarObjectKey',
      'passwordHash',
      'googleSub',
      'refreshSessions',
    ])
      expect(user).not.toHaveProperty(field);
    expect(uploaded[0]).toMatch(
      new RegExp(`^${avatarPrefix}/${userId}/[a-f0-9-]+\\.png$`),
    );
    expect(objects.has(initialKey)).toBe(false);
    expect((await account()).avatarObjectKey).toBe(uploaded[0]);
    expect(
      (
        await request(app.getHttpServer())
          .get('/auth/me')
          .auth(token, { type: 'bearer' })
          .expect(200)
      ).body.data,
    ).toEqual(user);
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password })
      .expect(200);
    expect(login.body.data.user).toEqual(user);
    const refresh = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: login.body.data.refreshToken })
      .expect(200);
    expect(refresh.body.data.user).toEqual(user);
    const article = await request(app.getHttpServer())
      .get(`/articles/${prefix}`)
      .expect(200);
    expect(article.body.data.author).toMatchObject({
      id: userId,
      name: 'Updated',
      avatarUrl: user.avatarUrl,
      slug: initialAuthor.slug,
      jobTitle: 'Editor',
      bio: 'Updated biography.',
      linkedinUrl: '',
    });
    const afterArticle = await prisma.article.findUniqueOrThrow({
      where: { id: articleId },
    });
    expect(afterArticle).toEqual(beforeArticle);
    const other = await prisma.user.findUniqueOrThrow({
      where: { id: withoutProfileId },
    });
    expect(other.firstName).toBe('Initial');
  });

  it('preserves omitted fields and trims text on partial updates', async () => {
    const response = await patch({
      lastName: '   ',
      authorProfile: { bio: '  First line\nSecond line  ' },
    }).expect(200);
    expect(response.body.data).toMatchObject({
      firstName: 'Initial',
      lastName: null,
      avatarUrl: storage.publicUrl(initialKey),
      authorProfile: { ...initialAuthor, bio: 'First line\nSecond line' },
    });
    expect(uploaded).toEqual([]);
    expect(removed).toEqual([]);
  });

  it.each(['png', 'jpeg', 'webp'] as const)(
    'accepts an avatar-only %s request',
    async (format) => {
      const image = await sharp(png).toFormat(format).toBuffer();
      await request(app.getHttpServer())
        .patch(path)
        .auth(token, { type: 'bearer' })
        .attach('avatar', image, {
          filename: `avatar.${format}`,
          contentType: `image/${format}`,
        })
        .expect(200);
      const user = await account();
      expect(user.firstName).toBe('Initial');
      expect(user.authorProfile?.bio).toBe(initialAuthor.bio);
      expect(objects.size).toBe(1);
      expect(user.avatarObjectKey).toBe(uploaded[0]);
    },
  );

  it('removes an avatar with profile data and supports repeated removal', async () => {
    const result = await patch({
      firstName: 'New name',
      removeAvatar: true,
    }).expect(200);
    expect(result.body.data).toMatchObject({
      firstName: 'New name',
      avatarUrl: null,
    });
    expect((await account()).avatarObjectKey).toBeNull();
    expect(removed).toEqual([initialKey]);
    await patch({ removeAvatar: true }).expect(200);
    expect(removed).toEqual([initialKey]);
  });

  it('preserves external files and never derives a delete key from a legacy avatar URL', async () => {
    await prisma.user.update({
      where: { id: userId },
      data: {
        avatarUrl: 'https://other.example.test/old.png',
        avatarObjectKey: null,
      },
    });
    await attach().expect(200);
    expect(removed).toEqual([]);
    await prisma.user.update({
      where: { id: userId },
      data: {
        avatarObjectKey: `${avatarPrefix}/${withoutProfileId}/someone-else.png`,
      },
    });
    await patch({ removeAvatar: true }).expect(200);
    expect(removed).toEqual([]);
  });

  it('allows names and avatars without an author profile but refuses author edits', async () => {
    await attach({ lastName: 'Changed' }, withoutProfileToken)
      .expect(200)
      .expect((response) =>
        expect(response.body.data.authorProfile).toBeNull(),
      );
    uploaded.length = 0;
    const result = await attach(
      { firstName: 'Must not save', authorProfile: { bio: 'Biography' } },
      withoutProfileToken,
    ).expect(409);
    expect(result.body.error.code).toBe('AUTHOR_PROFILE_REQUIRED');
    expect(uploaded).toEqual([]);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: withoutProfileId } }))
        .firstName,
    ).toBe('Initial');
  });

  it.each([
    [{ firstName: null }, 'profile.firstName'],
    [{ firstName: ' ' }, 'profile.firstName'],
    [{ firstName: 'x'.repeat(101) }, 'profile.firstName'],
    [{ lastName: 42 }, 'profile.lastName'],
    [{ lastName: 'x'.repeat(101) }, 'profile.lastName'],
    [{ authorProfile: null }, 'profile.authorProfile'],
    [{ authorProfile: [] }, 'profile.authorProfile'],
    [{ authorProfile: { jobTitle: ' ' } }, 'profile.authorProfile.jobTitle'],
    [
      { authorProfile: { jobTitle: 'x'.repeat(121) } },
      'profile.authorProfile.jobTitle',
    ],
    [{ authorProfile: { bio: null } }, 'profile.authorProfile.bio'],
    [{ authorProfile: { bio: 'x'.repeat(2001) } }, 'profile.authorProfile.bio'],
    [
      { authorProfile: { linkedinUrl: 'javascript:alert(1)' } },
      'profile.authorProfile.linkedinUrl',
    ],
    [
      {
        authorProfile: {
          linkedinUrl: 'https://linkedin.com.evil.test/in/person/',
        },
      },
      'profile.authorProfile.linkedinUrl',
    ],
    [
      { authorProfile: { linkedinUrl: 'https://example.test/in/person/' } },
      'profile.authorProfile.linkedinUrl',
    ],
    [{ authorProfile: { slug: null } }, 'profile.authorProfile.slug'],
    [{ authorProfile: { slug: ' ' } }, 'profile.authorProfile.slug'],
    [{ authorProfile: { slug: 'Upper-Case' } }, 'profile.authorProfile.slug'],
    [{ authorProfile: { slug: 'invalid/slug' } }, 'profile.authorProfile.slug'],
    [{ authorProfile: { slug: '-start' } }, 'profile.authorProfile.slug'],
    [{ authorProfile: { slug: 'end-' } }, 'profile.authorProfile.slug'],
    [{ authorProfile: { slug: 'two--dashes' } }, 'profile.authorProfile.slug'],
    [
      { authorProfile: { slug: 'x'.repeat(181) } },
      'profile.authorProfile.slug',
    ],
    [{ authorProfile: { unknown: true } }, 'profile.authorProfile.unknown'],
    [{ avatarUrl: 'https://example.test/avatar.png' }, 'profile.avatarUrl'],
    [{ userId: 'someone-else' }, 'profile.userId'],
    [{ email: 'new@example.test' }, 'profile.email'],
    [{ role: 'CUSTOMER' }, 'profile.role'],
    [{ permissions: [] }, 'profile.permissions'],
    [{ removeAvatar: 'true' }, 'profile.removeAvatar'],
    [{ removeAvatar: null }, 'profile.removeAvatar'],
  ])(
    'rejects invalid or immutable profile fields: %j',
    async (profile, field) => {
      const before = await account();
      const result = await attach(profile).expect(400);
      expect(result.body.error.code).toBe('VALIDATION_ERROR');
      expect(result.body.error.fields).toHaveProperty(field);
      expect(uploaded).toEqual([]);
      expect(await account()).toEqual(before);
    },
  );

  it.each(['{', 'null', '[]', 'true', '"text"'])(
    'rejects invalid profile JSON: %s',
    async (profile) => {
      const result = await request(app.getHttpServer())
        .patch(path)
        .auth(token, { type: 'bearer' })
        .field('profile', profile)
        .expect(400);
      expect(result.body.error.fields.profile).toBeDefined();
    },
  );

  it('rejects empty requests, incompatible avatar actions, and unexpected multipart input', async () => {
    for (const profile of [{}, { removeAvatar: false }, { authorProfile: {} }])
      await patch(profile).expect(400);
    const conflict = await attach({
      firstName: 'Must not save',
      removeAvatar: true,
    }).expect(400);
    expect(conflict.body.error.fields.avatar).toEqual([
      'CONFLICTS_WITH_REMOVE_AVATAR',
    ]);
    await request(app.getHttpServer())
      .patch(path)
      .auth(token, { type: 'bearer' })
      .field('userId', withoutProfileId)
      .expect(400);
    await patch({ firstName: 'Updated' })
      .field('profile', '{"firstName":"Duplicate"}')
      .expect(400);
    await patch({ firstName: 'Updated' })
      .attach('file', png, 'wrong-field.png')
      .expect(400);
    await attach().attach('avatar', png, 'second.png').expect(400);
    await request(app.getHttpServer())
      .patch(path)
      .auth(token, { type: 'bearer' })
      .send({})
      .expect(415);
    expect(uploaded).toEqual([]);
  });

  it.each([
    [Buffer.from('<svg></svg>'), 'image/svg+xml', 'UNSUPPORTED_FORMAT'],
    [Buffer.from('not an image'), 'image/png', 'INVALID_IMAGE'],
  ])('rejects invalid avatar content', async (body, contentType, code) => {
    const result = await patch({ firstName: 'Must not save' })
      .attach('avatar', body, { filename: 'image', contentType })
      .expect(400);
    expect(result.body.error.fields.avatar).toEqual([code]);
    expect(uploaded).toEqual([]);
    expect((await account()).firstName).toBe('Initial');
  });

  it('rejects MIME mismatches, truncated images, and oversized uploads', async () => {
    const mismatch = await patch({ firstName: 'Must not save' })
      .attach('avatar', png, {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);
    expect(mismatch.body.error.fields.avatar).toEqual(['UNSUPPORTED_FORMAT']);
    const jpeg = await sharp(png).jpeg().toBuffer();
    const truncated = await patch({ firstName: 'Must not save' })
      .attach('avatar', jpeg.subarray(0, jpeg.length - 20), {
        filename: 'truncated.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);
    expect(truncated.body.error.fields.avatar).toEqual(['INVALID_IMAGE']);
    await patch({ firstName: 'Must not save' })
      .attach('avatar', Buffer.alloc(5 * 1024 * 1024 + 1), {
        filename: 'large.png',
        contentType: 'image/png',
      })
      .expect(413);
    await request(app.getHttpServer())
      .patch(path)
      .auth(token, { type: 'bearer' })
      .field('profile', 'x'.repeat(64 * 1024 + 1))
      .expect(400);
    expect(uploaded).toEqual([]);
    expect((await account()).firstName).toBe('Initial');
  });

  it('preserves all data and compensates a failed storage upload', async () => {
    const before = await account();
    uploadFails = true;
    const response = await attach({
      firstName: 'Must not save',
      authorProfile: { bio: 'Must not save' },
    }).expect(503);
    expect(response.body.error.code).toBe('AVATAR_STORAGE_UNAVAILABLE');
    expect(await account()).toEqual(before);
    expect(objects.has(initialKey)).toBe(true);
    expect(objects.has(uploaded[0]!)).toBe(false);
  });

  it('rolls back profile and author changes and removes the new file on database commit failure', async () => {
    const before = await account();
    await attach({
      firstName: 'Reject transaction test',
      authorProfile: { bio: 'Must roll back' },
    }).expect(500);
    expect(await account()).toEqual(before);
    expect(removed).toEqual(uploaded);
    expect(objects.has(initialKey)).toBe(true);
    expect(objects.size).toBe(1);
  });

  it('rechecks author availability after upload and discards the new object on conflict', async () => {
    afterUpload = async () => {
      await prisma.authorProfile.delete({ where: { userId } });
    };
    await attach({
      firstName: 'Must not save',
      authorProfile: { bio: 'Biography' },
    }).expect(409);
    const user = await account();
    expect(user.firstName).toBe('Initial');
    expect(user.avatarObjectKey).toBe(initialKey);
    expect(removed).toEqual(uploaded);
  });

  it('keeps a successful replacement when old-object cleanup fails', async () => {
    removeFails = true;
    const response = await attach().expect(200);
    expect(response.body.data.avatarUrl).toBe(storage.publicUrl(uploaded[0]!));
    expect((await account()).avatarObjectKey).toBe(uploaded[0]);
    expect(objects.has(uploaded[0]!)).toBe(true);
  });

  it('serializes concurrent replacements without deleting the winning avatar', async () => {
    await Promise.all([
      attach({ firstName: 'Concurrent name' }).expect(200),
      attach({ authorProfile: { bio: 'Concurrent biography' } }).expect(200),
    ]);
    const user = await account();
    expect(user.firstName).toBe('Concurrent name');
    expect(user.authorProfile?.bio).toBe('Concurrent biography');
    expect(uploaded).toHaveLength(2);
    expect(objects.size).toBe(1);
    expect(objects.has(user.avatarObjectKey!)).toBe(true);
    expect(removed).not.toContain(user.avatarObjectKey);
  });

  it('documents the single multipart endpoint and the public account response', async () => {
    const docs = (
      await request(app.getHttpServer()).get('/docs-json').expect(200)
    ).body;
    expect(docs.paths[path].patch.security).toEqual([{ bearer: [] }]);
    expect(
      docs.paths[path].patch.requestBody.content['multipart/form-data'].schema
        .properties,
    ).toMatchObject({
      profile: { type: 'string' },
      avatar: { type: 'string', format: 'binary' },
    });
    for (const status of [
      '200',
      '400',
      '401',
      '403',
      '409',
      '413',
      '415',
      '503',
    ])
      expect(docs.paths[path].patch.responses[status]).toBeDefined();
    expect(
      docs.components.schemas.UpdateProfileDto.properties.authorProfile,
    ).toBeDefined();
    expect(
      docs.components.schemas.AuthUserResponseDto.properties.avatarUrl,
    ).toMatchObject({ type: 'string', nullable: true });
    expect(
      docs.components.schemas.AuthUserResponseDto.properties.avatarObjectKey,
    ).toBeUndefined();
    expect(docs.paths['/authors/{slug}'].get.responses['200']).toBeDefined();
    expect(
      docs.components.schemas.UpdateAuthorProfileDto.properties.slug,
    ).toMatchObject({ maxLength: 180 });
  });

  it('changes the author slug atomically and resolves every previous URL directly to the latest slug', async () => {
    const first = `first-${randomUUID()}`;
    const second = `second-${randomUUID()}`;
    const before = await prisma.article.findUniqueOrThrow({
      where: { id: articleId },
    });
    await request(app.getHttpServer())
      .get(`/authors/${initialAuthor.slug}`)
      .expect(200)
      .expect((response) =>
        expect(response.body.data).toEqual({ slug: initialAuthor.slug }),
      );
    await attach({ firstName: 'Updated', authorProfile: { slug: first } })
      .expect(200)
      .expect((response) => {
        expect(response.body.data.authorProfile.slug).toBe(first);
        expect(response.body.data.authorProfile).not.toHaveProperty(
          'previousSlugs',
        );
      });
    await patch({ authorProfile: { slug: first } }).expect(200);
    expect(
      (await prisma.authorProfile.findUniqueOrThrow({ where: { userId } }))
        .previousSlugs,
    ).toEqual([initialAuthor.slug]);
    await patch({ authorProfile: { slug: second } }).expect(200);
    for (const slug of [initialAuthor.slug, first, second]) {
      const response = await request(app.getHttpServer())
        .get(`/authors/${slug}`)
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(response.body.data).toEqual({ slug: second });
    }
    const article = await request(app.getHttpServer())
      .get(`/articles/${prefix}`)
      .expect(200);
    expect(article.body.data.author.slug).toBe(second);
    expect(
      await prisma.article.findUniqueOrThrow({ where: { id: articleId } }),
    ).toEqual(before);
    const reserved = await patch({
      authorProfile: { slug: initialAuthor.slug },
    }).expect(409);
    expect(reserved.body.error.code).toBe('AUTHOR_SLUG_CONFLICT');
    expect(
      (await prisma.authorProfile.findUniqueOrThrow({ where: { userId } }))
        .slug,
    ).toBe(second);
    await request(app.getHttpServer())
      .get(`/authors/unknown-${randomUUID()}`)
      .expect(404);
    await request(app.getHttpServer()).get('/authors/Invalid').expect(404);
  });

  async function otherAuthor(slug: string) {
    const user = await prisma.user.create({
      data: {
        email: `other-${randomUUID()}@example.test`,
        firstName: 'Other',
        passwordHash: await hashPassword(password),
        role: 'STAFF',
        permissionGrants: { create: { permission: 'CMS_ACCESS' } },
        authorProfile: { create: { ...initialAuthor, slug } },
      },
    });
    userIds.push(user.id);
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password })
      .expect(200);
    return { id: user.id, token: login.body.data.accessToken as string };
  }

  it('rejects another author current or previous slug without committing names or avatar files', async () => {
    const slug = `taken-${randomUUID()}`;
    const previous = `reserved-${randomUUID()}`;
    const other = await otherAuthor(slug);
    await prisma.authorProfile.update({
      where: { userId: other.id },
      data: { previousSlugs: [previous] },
    });
    const before = await account();
    for (const value of [slug, previous]) {
      const response = await attach({
        firstName: 'Must not save',
        authorProfile: { slug: value },
      }).expect(409);
      expect(response.body.error.fields['profile.authorProfile.slug']).toEqual([
        'ALREADY_USED',
      ]);
      expect(await account()).toEqual(before);
      expect(objects.size).toBe(1);
    }
    expect(removed).toEqual(uploaded);
  });

  it('serializes slug claims across authors so exactly one succeeds', async () => {
    const other = await otherAuthor(`other-${randomUUID()}`);
    const slug = `shared-${randomUUID()}`;
    const responses = await Promise.all([
      patch({ authorProfile: { slug } }).then((response) => response),
      patch({ authorProfile: { slug } }, other.token).then(
        (response) => response,
      ),
    ]);
    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    expect(await prisma.authorProfile.count({ where: { slug } })).toBe(1);
  });
});
