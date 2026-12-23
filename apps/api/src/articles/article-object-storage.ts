import { Injectable } from '@nestjs/common';
import { SpacesStorage } from '../media/spaces-storage.js';

@Injectable()
export class ArticleObjectStorage {
  constructor(private readonly storage: SpacesStorage) {}

  put(objectKey: string, body: Buffer, contentType: string): Promise<void> {
    return this.storage.put(objectKey, body, contentType);
  }

  remove(objectKey: string): Promise<void> {
    if (!objectKey.startsWith(`${this.keyPrefix()}/`)) {
      throw new Error('Media object is outside the configured article prefix');
    }
    return this.storage.remove(objectKey);
  }

  objectKey(folder: 'covers' | 'body' | 'banners', fileName: string): string {
    return `${this.keyPrefix()}/${folder}/${fileName}`;
  }

  publicUrl(objectKey: string): string {
    return this.storage.publicUrl(objectKey);
  }

  private keyPrefix(): string {
    const prefix = process.env.SPACES_ARTICLE_PREFIX?.trim().replace(
      /^\/+|\/+$/g,
      '',
    );
    if (!prefix || prefix.includes('..') || !/^[a-zA-Z0-9/_-]+$/.test(prefix)) {
      throw new Error('SPACES_ARTICLE_PREFIX is invalid');
    }
    return prefix;
  }
}
