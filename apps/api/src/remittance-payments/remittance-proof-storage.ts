import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';

export function remittanceStoragePrefix() {
  const prefix = process.env.SPACES_REMITTANCE_PREFIX?.trim();
  if (
    !prefix ||
    !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix) ||
    prefix.length > 972
  )
    throw new Error('SPACES_REMITTANCE_PREFIX is invalid');
  return prefix;
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for proof storage`);
  return value;
}

@Injectable()
export class RemittanceProofStorage implements OnModuleDestroy {
  private connection?: { bucket: string; client: S3Client };

  private connect() {
    if (this.connection) return this.connection;
    const bucket = required('SPACES_BUCKET');
    const endpoint = required('SPACES_ENDPOINT');
    if (new URL(endpoint).protocol !== 'https:')
      throw new Error('Payment proof storage must use HTTPS');
    this.connection = {
      bucket,
      client: new S3Client({
        region: required('SPACES_REGION'),
        endpoint,
        forcePathStyle: false,
        credentials: {
          accessKeyId: required('SPACES_ACCESS_KEY_ID'),
          secretAccessKey: required('SPACES_SECRET_ACCESS_KEY'),
        },
      }),
    };
    return this.connection;
  }

  async put(key: string, body: Buffer, mimeType: string) {
    const { bucket, client } = this.connect();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: mimeType,
        CacheControl: 'private, no-store',
        // No ACL: use the bucket's private default, including ACL-disabled buckets.
      }),
      { abortSignal: AbortSignal.timeout(10_000) },
    );
  }

  async read(key: string, sizeBytes: number) {
    const { bucket, client } = this.connect();
    const signal = AbortSignal.timeout(10_000);
    const { Body } = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { abortSignal: signal },
    );
    if (!Body) throw new Error('Missing proof body');
    const stream = Body.transformToWebStream();
    const reader = stream.getReader();
    const body = Buffer.alloc(sizeBytes);
    let offset = 0;
    const abort = () => {
      void reader.cancel().catch(() => undefined);
    };
    signal.addEventListener('abort', abort, { once: true });
    try {
      signal.throwIfAborted();
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (offset + chunk.value.length > sizeBytes)
          throw new Error('Unexpected proof length');
        body.set(chunk.value, offset);
        offset += chunk.value.length;
      }
      signal.throwIfAborted();
      if (offset !== sizeBytes) throw new Error('Unexpected proof length');
      return body;
    } finally {
      signal.removeEventListener('abort', abort);
      await reader.cancel();
    }
  }

  async remove(key: string) {
    const { bucket, client } = this.connect();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(5_000),
    });
  }

  onModuleDestroy() {
    this.connection?.client.destroy();
  }
}
