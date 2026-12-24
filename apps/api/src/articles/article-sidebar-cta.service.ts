import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { MediaKind, type Prisma } from '../generated/prisma/client.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { ArticleMediaService } from './article-media.service.js';
import { lockArticleMediaReferences } from './article-media-reference-lock.js';
import { toMediaResponse } from './article-response.mapper.js';
import {
  ARTICLE_SIDEBAR_CTA,
  type CmsArticleSidebarCtaResponseDto,
  type PublicArticleSidebarCtaResponseDto,
  type UpdateArticleSidebarCtaDto,
} from './dto/article-sidebar-cta.dto.js';

const where = { key: ARTICLE_SIDEBAR_CTA };
const include = { image: true } as const;
type Settings = Prisma.ArticleSidebarCtaSettingsGetPayload<{
  include: typeof include;
}>;

function toCmsResponse(settings: Settings): CmsArticleSidebarCtaResponseDto {
  const {
    version,
    image,
    imageAlt,
    linkUrl,
    openInNewTab,
    updatedAt,
    updatedById,
  } = settings;
  return {
    key: ARTICLE_SIDEBAR_CTA,
    version,
    image: image ? toMediaResponse(image) : null,
    imageAlt,
    linkUrl,
    openInNewTab,
    updatedAt,
    updatedById,
  };
}

function versionConflict() {
  return new ConflictException({
    code: 'ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT',
    message:
      'Article sidebar CTA has changed; read the current version before saving',
  });
}

function isSidebarLink(url: string) {
  if (/[\\\s\p{Cc}<>"`{}|^]/u.test(url) || /%(?![0-9a-f]{2})/i.test(url))
    return false;
  if (/^\/(?!\/)/.test(url)) return true;
  // Reject forms WHATWG URL repairs (e.g. a third slash), and require a host.
  if (!/^https?:\/\/[^/?#]+/i.test(url)) return false;
  return Boolean(URL.parse(url)?.hostname);
}

@Injectable()
export class ArticleSidebarCtaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: ArticleMediaService,
  ) {}

  async getPublic(): Promise<PublicArticleSidebarCtaResponseDto | null> {
    const { image, imageAlt, linkUrl, openInNewTab, updatedAt } =
      await this.prisma.articleSidebarCtaSettings.findUniqueOrThrow({
        where,
        include,
      });
    if (!image) return null;
    if (!imageAlt)
      throw new Error('Article sidebar CTA is missing its image alt');
    return {
      key: ARTICLE_SIDEBAR_CTA,
      image: toMediaResponse(image),
      imageAlt,
      linkUrl,
      openInNewTab,
      updatedAt,
    };
  }

  async getCms() {
    return toCmsResponse(
      await this.prisma.articleSidebarCtaSettings.findUniqueOrThrow({
        where,
        include,
      }),
    );
  }

  async update(
    updatedById: string,
    input: UpdateArticleSidebarCtaDto,
    file?: Express.Multer.File,
  ) {
    const current =
      await this.prisma.articleSidebarCtaSettings.findUniqueOrThrow({ where });
    if (current.version !== input.version) throw versionConflict();
    if (!file && !current.imageMediaId)
      throw fieldValidationException({ image: ['REQUIRED'] });
    const linkUrl =
      input.linkUrl === undefined ? current.linkUrl : input.linkUrl || null;
    if (linkUrl && !isSidebarLink(linkUrl)) {
      throw fieldValidationException({ linkUrl: ['INVALID_FORMAT'] });
    }
    if (!linkUrl && input.openInNewTab === true) {
      throw fieldValidationException({ openInNewTab: ['LINK_REQUIRED'] });
    }
    const kind = MediaKind.BANNER_ILLUSTRATION;
    const uploaded = file
      ? await this.media.uploadImage(kind, file)
      : undefined;
    const persist = () =>
      this.prisma.$transaction(async (db) => {
        // Image replacement and gallery deletion use the same lock order:
        // exclusive reference lock, then database writes.
        if (uploaded) await lockArticleMediaReferences(db, 'delete-asset');
        const existing = await db.articleSidebarCtaSettings.findUniqueOrThrow({
          where,
          include,
        });
        if (existing.version !== input.version) throw versionConflict();
        const image = uploaded
          ? await db.mediaAsset.create({
              data: { ...uploaded, kind, uploadedById: updatedById },
            })
          : undefined;
        const { count } = await db.articleSidebarCtaSettings.updateMany({
          where: { ...where, version: input.version },
          data: {
            imageMediaId: image?.id,
            imageAlt: input.imageAlt,
            linkUrl,
            openInNewTab: linkUrl
              ? (input.openInNewTab ?? existing.openInNewTab)
              : false,
            version: { increment: 1 },
            updatedAt: new Date(),
            updatedById,
          },
        });
        if (!count) throw versionConflict();
        let discarded: string | undefined;
        if (
          image &&
          existing.image &&
          !(await this.media.isAssetInUse(db, existing.image))
        ) {
          await db.mediaAsset.delete({ where: { id: existing.image.id } });
          discarded = existing.image.objectKey;
        }
        const settings = await db.articleSidebarCtaSettings.findUniqueOrThrow({
          where,
          include,
        });
        return { settings, discarded };
      });

    let result: Awaited<ReturnType<typeof persist>>;
    try {
      result = await persist();
    } catch (error) {
      if (uploaded) await this.media.discard(uploaded.objectKey);
      throw error;
    }
    if (result.discarded) await this.media.discard(result.discarded);
    return toCmsResponse(result.settings);
  }
}
