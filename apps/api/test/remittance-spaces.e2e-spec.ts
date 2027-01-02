import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Test } from '@nestjs/testing';
import { SpacesStorage } from '../src/media/spaces-storage.js';
import { RemittanceProofStorage } from '../src/remittance-payments/remittance-proof-storage.js';

it('uses the same Spaces connection and bucket while keeping proof commands private', async () => {
  vi.stubEnv('SPACES_REGION', 'sgp1');
  vi.stubEnv('SPACES_ENDPOINT', 'https://spaces.example.test');
  vi.stubEnv('SPACES_BUCKET', 'shared-fixture');
  vi.stubEnv('SPACES_ACCESS_KEY_ID', 'synthetic-id');
  vi.stubEnv('SPACES_SECRET_ACCESS_KEY', 'synthetic-secret');
  vi.stubEnv('SPACES_CDN_BASE_URL', 'https://cdn.example.test');
  vi.stubEnv('SPACES_REMITTANCE_PREFIX', 'remittance/staging');
  vi.stubEnv('REMITTANCE_PROOF_STORAGE_BUCKET', 'unused-legacy-bucket');
  const bytes = Buffer.from('synthetic proof');
  const legacyKey = 'payment-proofs/legacy-object';
  const objects = new Map<string, Buffer>([[legacyKey, bytes]]);
  const send = vi
    .spyOn(S3Client.prototype, 'send')
    .mockImplementation(async function (this: S3Client, command: unknown) {
      expect(await this.config.region()).toBe('sgp1');
      expect((await this.config.endpoint?.())?.hostname).toBe(
        'spaces.example.test',
      );
      expect(await this.config.credentials()).toMatchObject({
        accessKeyId: 'synthetic-id',
        secretAccessKey: 'synthetic-secret',
      });
      if (command instanceof PutObjectCommand) {
        expect(command.input.Bucket).toBe('shared-fixture');
        const { Key, Body } = command.input;
        if (!Key || !Buffer.isBuffer(Body)) throw new Error('Invalid test PUT');
        objects.set(Key, Body);
        return {};
      }
      if (command instanceof GetObjectCommand) {
        expect(command.input).toEqual({
          Bucket: 'shared-fixture',
          Key: legacyKey,
        });
        return {
          Body: {
            transformToWebStream: () =>
              new ReadableStream({
                start(controller) {
                  controller.enqueue(objects.get(legacyKey));
                  controller.close();
                },
              }),
          },
        };
      }
      if (command instanceof DeleteObjectCommand) {
        expect(command.input).toEqual({
          Bucket: 'shared-fixture',
          Key: legacyKey,
        });
        objects.delete(legacyKey);
        return {};
      }
      throw new Error('Unexpected S3 command');
    });
  const module = await Test.createTestingModule({
    providers: [SpacesStorage, RemittanceProofStorage],
  }).compile();
  try {
    const media = module.get(SpacesStorage);
    const proofs = module.get(RemittanceProofStorage);
    for (const key of [
      'articles/staging/example.png',
      'avatars/staging/example.png',
      'remittance-provider-logos/staging/provider/example.png',
    ]) {
      await media.put(key, bytes, 'image/png');
      expect(send.mock.lastCall?.[0]).toHaveProperty('input', {
        Bucket: 'shared-fixture',
        Key: key,
        Body: bytes,
        ContentType: 'image/png',
        ACL: 'public-read',
        CacheControl: 'public, max-age=31536000, immutable',
      });
      expect(media.publicUrl(key)).toBe(`https://cdn.example.test/${key}`);
    }
    for (const kind of [
      'payment-proofs',
      'payout-proofs',
      'refund-proofs',
      'recipient-qrs',
    ]) {
      const key = `remittance/staging/${kind}/new-object`;
      await proofs.put(key, bytes, 'image/png');
      expect(send.mock.lastCall?.[0]).toHaveProperty('input', {
        Bucket: 'shared-fixture',
        Key: key,
        Body: bytes,
        ContentType: 'image/png',
        CacheControl: 'private, no-store',
      });
    }
    expect(await proofs.read(legacyKey, bytes.length)).toEqual(bytes);
    await proofs.remove(legacyKey);
    expect(objects.has(legacyKey)).toBe(false);
    expect(send).toHaveBeenCalledTimes(9);
  } finally {
    await module.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  }
});
