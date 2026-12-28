import {
  generateKeyPairSync,
  randomUUID,
  sign,
  type KeyObject,
} from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OAuth2Client } from 'google-auth-library';
import { CertificateFormat } from 'google-auth-library/build/src/auth/oauth2client.js';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureLogging } from '../src/logging/configure-logging.js';

const clientId = 'google-verifier-fixture.apps.googleusercontent.com';
const keyId = 'fixture-signing-key';

describe('Google token verification through the auth API', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let privateKey: KeyObject;
  let otherPrivateKey: KeyObject;
  let publicKey: string;
  const createdUserIds: string[] = [];
  // Replace only Google's public-key retrieval. The production verifier and
  // google-auth-library signature/claim verification remain connected.
  const certificates = vi.spyOn(
    OAuth2Client.prototype,
    'getFederatedSignonCertsAsync',
  );

  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (!url || !new URL(url).pathname.endsWith('_test'))
      throw new Error('Requires a disposable *_test database');
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    privateKey = keys.privateKey;
    publicKey = keys.publicKey
      .export({ type: 'spki', format: 'pem' })
      .toString();
    otherPrivateKey = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    }).privateKey;
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await configureLogging(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    vi.stubEnv('GOOGLE_WEB_CLIENT_ID', clientId);
    certificates.mockReset().mockResolvedValue({
      certs: { [keyId]: publicKey },
      format: CertificateFormat.PEM,
    });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.refreshSession.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app?.close();
    certificates.mockRestore();
    vi.unstubAllEnvs();
  });

  function claims(changes: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    return {
      iss: 'https://accounts.google.com',
      aud: clientId,
      iat: now - 60,
      exp: now + 3600,
      sub: randomUUID(),
      email: `google-verifier-${randomUUID()}@example.test`,
      email_verified: true,
      given_name: 'Google',
      family_name: 'Fixture',
      ...changes,
    };
  }

  function idToken(
    payload: Record<string, unknown>,
    signingKey = privateKey,
    kid = keyId,
  ) {
    const encode = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const input = `${encode({ alg: 'RS256', typ: 'JWT', kid })}.${encode(payload)}`;
    return `${input}.${sign('RSA-SHA256', Buffer.from(input), signingKey).toString('base64url')}`;
  }

  async function rejected(token: string) {
    const userCount = await prisma.user.count();
    const sessionCount = await prisma.refreshSession.count();
    const response = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ idToken: token, acceptedTerms: true })
      .expect(401);
    expect(response.body.request_id).toBe(response.headers['x-request-id']);
    expect(response.body.error).toEqual({
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Invalid Google ID token',
    });
    expect(await prisma.user.count()).toBe(userCount);
    expect(await prisma.refreshSession.count()).toBe(sessionCount);
  }

  it('verifies a signed identity and completes account creation, me, refresh and logout', async () => {
    const identity = claims();
    const token = idToken(identity);
    await request(app.getHttpServer())
      .post('/auth/google')
      .send({ idToken: token })
      .expect(400)
      .expect(({ body }) =>
        expect(body.error.code).toBe('TERMS_ACCEPTANCE_REQUIRED'),
      );
    const created = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ idToken: token, acceptedTerms: true })
      .expect(200);
    const userId = created.body.data.user.id as string;
    createdUserIds.push(userId);
    expect(created.body.data.user).toMatchObject({
      id: userId,
      email: identity.email,
      firstName: 'Google',
      lastName: 'Fixture',
      role: 'CUSTOMER',
    });
    expect(created.body.data.user).not.toHaveProperty('googleSub');
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    ).toMatchObject({ googleSub: identity.sub, passwordHash: null });
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${created.body.data.accessToken}`)
      .expect(200)
      .expect(({ body }) => expect(body.data.id).toBe(userId));
    const again = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ idToken: token })
      .expect(200);
    expect(again.body.data.user.id).toBe(userId);
    const rotated = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: created.body.data.refreshToken })
      .expect(200);
    await request(app.getHttpServer())
      .post('/auth/logout')
      .send({ refreshToken: rotated.body.data.refreshToken })
      .expect(204);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: rotated.body.data.refreshToken })
      .expect(401);
    expect(certificates).toHaveBeenCalled();
  });

  it('accepts the alternate documented Google issuer', async () => {
    const result = await request(app.getHttpServer())
      .post('/auth/google')
      .send({
        idToken: idToken(claims({ iss: 'accounts.google.com' })),
        acceptedTerms: true,
      })
      .expect(200);
    createdUserIds.push(result.body.data.user.id as string);
  });

  it.each([
    ['wrong audience', { aud: 'another-client.apps.googleusercontent.com' }],
    ['wrong issuer', { iss: 'https://identity.example.test' }],
    [
      'expired token',
      {
        iat: Math.floor(Date.now() / 1000) - 7200,
        exp: Math.floor(Date.now() / 1000) - 3600,
      },
    ],
    [
      'future issue time',
      {
        iat: Math.floor(Date.now() / 1000) + 3600,
        exp: Math.floor(Date.now() / 1000) + 7200,
      },
    ],
    ['missing expiry', { exp: undefined }],
    ['missing issue time', { iat: undefined }],
    ['missing subject', { sub: undefined }],
    ['missing email', { email: undefined }],
    ['unverified email', { email_verified: false }],
    ['missing email verification', { email_verified: undefined }],
  ])(
    'rejects %s without creating accounts or sessions',
    async (_name, changes) => {
      await rejected(idToken(claims(changes)));
    },
  );

  it('rejects a signature that does not match the trusted test key', async () => {
    await rejected(idToken(claims(), otherPrivateKey));
  });

  it('rejects an unknown signing key ID', async () => {
    await rejected(idToken(claims(), privateKey, 'unknown-key'));
  });

  it('rejects malformed tokens without leaking token details', async () => {
    await rejected('not-a-google-id-token');
  });

  it('fails closed when public keys cannot be retrieved', async () => {
    certificates.mockRejectedValueOnce(
      new Error('Synthetic certificate retrieval failure'),
    );
    await rejected(idToken(claims()));
  });

  it('returns the configuration error when the server client ID is missing', async () => {
    vi.stubEnv('GOOGLE_WEB_CLIENT_ID', '');
    await request(app.getHttpServer())
      .post('/auth/google')
      .send({ idToken: idToken(claims()), acceptedTerms: true })
      .expect(503)
      .expect(({ body }) =>
        expect(body.error.code).toBe('GOOGLE_AUTH_NOT_CONFIGURED'),
      );
    expect(certificates).not.toHaveBeenCalled();
  });
});
