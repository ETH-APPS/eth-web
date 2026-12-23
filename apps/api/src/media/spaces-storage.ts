import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';

@Injectable()
export class SpacesStorage {
  private client?: S3Client;

  async put(
    objectKey: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.getClient().send(
      new PutObjectCommand({
        Bucket: this.required('SPACES_BUCKET'),
        Key: objectKey,
        Body: body,
        ContentType: contentType,
        ACL: 'public-read',
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  async remove(objectKey: string): Promise<void> {
    await this.getClient().send(
      new DeleteObjectCommand({
        Bucket: this.required('SPACES_BUCKET'),
        Key: objectKey,
      }),
      { abortSignal: AbortSignal.timeout(5_000) },
    );
  }

  publicUrl(objectKey: string): string {
    const base = this.requiredUrl('SPACES_CDN_BASE_URL').replace(/\/+$/, '');
    const encodedKey = objectKey.split('/').map(encodeURIComponent).join('/');
    return `${base}/${encodedKey}`;
  }

  private getClient(): S3Client {
    this.client ??= new S3Client({
      region: this.required('SPACES_REGION'),
      endpoint: this.requiredUrl('SPACES_ENDPOINT'),
      forcePathStyle: false,
      credentials: {
        accessKeyId: this.required('SPACES_ACCESS_KEY_ID'),
        secretAccessKey: this.required('SPACES_SECRET_ACCESS_KEY'),
      },
    });
    return this.client;
  }

  private required(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`${name} is required for media storage`);
    return value;
  }

  private requiredUrl(name: string): string {
    const value = this.required(name);
    const url = new URL(value);
    if (url.protocol !== 'https:') throw new Error(`${name} must use HTTPS`);
    return value;
  }
}
