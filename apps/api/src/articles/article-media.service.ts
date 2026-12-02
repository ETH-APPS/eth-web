import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import {
  MediaKind,
  Prisma,
  type MediaAsset,
} from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { ArticleObjectStorage } from './article-object-storage.js';
import { lockArticleMediaReferences } from './article-media-reference-lock.js';
import { toMediaResponse } from './article-response.mapper.js';
import {
  MediaGalleryStatus,
  type ArticleMediaListQueryDto,
  type UpdateArticleMediaDto,
} from './dto/article-media-list.dto.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const imageFormats = {
  jpeg: { extension: 'jpg', mimeType: 'image/jpeg' },
  png: { extension: 'png', mimeType: 'image/png' },
  webp: { extension: 'webp', mimeType: 'image/webp' },
} as const;
const acceptedMimeTypes = new Set<string>(
  Object.values(imageFormats).map(({ mimeType }) => mimeType),
);

export type UploadedArticleImage = {
  objectKey: string;
  publicUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
};

function toGalleryItem(asset: MediaAsset) {
  return {
    ...toMediaResponse(asset),
    createdAt: asset.createdAt.toISOString(),
    displayName: asset.displayName,
    archivedAt: asset.archivedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class ArticleMediaService {
  private readonly logger = new Logger(ArticleMediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: ArticleObjectStorage,
  ) {}

  async list({ kind, page, limit, status }: ArticleMediaListQueryDto) {
    const where = {
      ...(kind ? { kind } : {}),
      archivedAt: status === MediaGalleryStatus.ARCHIVED ? { not: null } : null,
    };
    const [items, total] = await this.prisma.$transaction(
      [
        this.prisma.mediaAsset.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.mediaAsset.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      items: items.map(toGalleryItem),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async updateGalleryItem(
    id: string,
    { displayName, archived }: UpdateArticleMediaDto,
  ) {
    if (displayName === undefined && archived === undefined) {
      throw fieldValidationException({ displayName: ['REQUIRED_OR_ARCHIVED'] });
    }
    try {
      const asset = await this.prisma.mediaAsset.update({
        where: { id },
        data: {
          ...(displayName !== undefined
            ? { displayName: displayName.trim() || null }
            : {}),
          ...(archived !== undefined
            ? { archivedAt: archived ? new Date() : null }
            : {}),
        },
      });
      return toGalleryItem(asset);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Media asset not found');
      }
      throw error;
    }
  }

  async deleteGalleryItem(id: string) {
    await this.prisma.$transaction(
      async (db) => {
        await lockArticleMediaReferences(db, 'delete-asset');
        const asset = await db.mediaAsset.findUnique({ where: { id } });
        if (!asset) throw new NotFoundException('Media asset not found');

        // Search the stored reference fields, including unpublished and revision
        // drafts. Substring matches deliberately err on the side of keeping files.
        const [usage] = await db.$queryRaw<{ used: boolean }[]>`
        SELECT (
          EXISTS (SELECT 1 FROM "Article" WHERE "coverMediaId" = ${id}::uuid
            OR strpos(lower("bodyHtml"), ${id.toLowerCase()}) > 0
            OR strpos("bodyHtml", ${asset.publicUrl}) > 0)
          OR EXISTS (SELECT 1 FROM "ArticleBanner" WHERE "imageMediaId" = ${id}::uuid)
          OR EXISTS (SELECT 1 FROM "ArticleDraft" WHERE
            lower("payload"->>'coverMediaId') = ${id.toLowerCase()}
            OR strpos(lower("payload"->>'bodyHtml'), ${id.toLowerCase()}) > 0
            OR strpos("payload"->>'bodyHtml', ${asset.publicUrl}) > 0)
        ) AS used`;
        if (usage?.used) {
          throw new ConflictException({
            code: 'MEDIA_IN_USE',
            message: 'Media is still used by an article, draft, or banner',
          });
        }

        // Delete the row first so PostgreSQL checks foreign keys before Spaces is
        // touched. If Spaces rejects the operation, roll back the database write.
        await db.mediaAsset.delete({ where: { id } });
        try {
          await this.storage.remove(asset.objectKey);
        } catch (error) {
          this.logger.error(
            `Failed to permanently remove media asset ${id}`,
            error instanceof Error ? error.stack : undefined,
          );
          throw new ServiceUnavailableException(
            'Media file could not be deleted from storage',
          );
        }
      },
      { timeout: 15_000 },
    );
  }

  async createAsset(
    uploadedById: string,
    kind: MediaKind,
    file: Express.Multer.File | undefined,
  ) {
    const uploaded = await this.uploadImage(kind, file);
    try {
      const media = await this.prisma.mediaAsset.create({
        data: { ...uploaded, kind, uploadedById },
      });
      return toMediaResponse(media);
    } catch (error) {
      await this.discard(uploaded.objectKey);
      throw error;
    }
  }

  async uploadImage(
    kind: MediaKind,
    file: Express.Multer.File | undefined,
  ): Promise<UploadedArticleImage> {
    const field = kind === MediaKind.BANNER_ILLUSTRATION ? 'image' : 'file';
    if (!file) throw fieldValidationException({ [field]: ['REQUIRED'] });
    if (file.size > MAX_IMAGE_BYTES) {
      throw fieldValidationException({ [field]: ['MAX_SIZE'] });
    }
    if (!acceptedMimeTypes.has(file.mimetype)) {
      throw fieldValidationException({ [field]: ['UNSUPPORTED_FORMAT'] });
    }

    let metadata: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
    try {
      const image = sharp(file.buffer, {
        failOn: 'error',
        limitInputPixels: 40_000_000,
      });
      metadata = await image.metadata();
    } catch {
      throw fieldValidationException({ [field]: ['INVALID_IMAGE'] });
    }

    const format = metadata.format as keyof typeof imageFormats | undefined;
    const details = format ? imageFormats[format] : undefined;
    if (
      !details ||
      details.mimeType !== file.mimetype ||
      !metadata.width ||
      !metadata.height
    ) {
      throw fieldValidationException({ [field]: ['UNSUPPORTED_FORMAT'] });
    }

    try {
      // Metadata alone can accept a truncated file whose pixels cannot be decoded.
      await sharp(file.buffer, {
        failOn: 'error',
        limitInputPixels: 40_000_000,
      }).stats();
    } catch {
      throw fieldValidationException({ [field]: ['INVALID_IMAGE'] });
    }

    const folder =
      kind === MediaKind.ARTICLE_COVER
        ? 'covers'
        : kind === MediaKind.ARTICLE_BODY
          ? 'body'
          : 'banners';
    const objectKey = this.storage.objectKey(
      folder,
      `${randomUUID()}.${details.extension}`,
    );
    await this.storage.put(objectKey, file.buffer, details.mimeType);
    return {
      objectKey,
      publicUrl: this.storage.publicUrl(objectKey),
      mimeType: details.mimeType,
      sizeBytes: file.size,
      width: metadata.width,
      height: metadata.height,
    };
  }

  async discard(objectKey: string): Promise<void> {
    try {
      await this.storage.remove(objectKey);
    } catch (error) {
      this.logger.error(
        `Failed to remove article object after database failure: ${objectKey}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
