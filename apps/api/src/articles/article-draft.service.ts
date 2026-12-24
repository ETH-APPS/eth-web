import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { isUUID, validate } from 'class-validator';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  fieldValidationException,
  validationException,
} from '../http/validation-exception.js';
import { ArticleService, articleRevisionConflict } from './article.service.js';
import { readArticleFaq } from './article-faq.js';
import { lockArticleMediaReferences } from './article-media-reference-lock.js';
import {
  bannerInclude,
  draftPayloadObject,
  toDraftResponse,
  toMediaResponse,
  toTaxonomyResponse,
  toBannerResponse,
} from './article-response.mapper.js';
import { CreateArticleDto } from './dto/create-article.dto.js';
import type { PublishArticleDraftDto } from './dto/publish-article-draft.dto.js';
import {
  articleDraftFields,
  type SaveArticleDraftDto,
  type UpdateArticleDraftDto,
} from './dto/save-article-draft.dto.js';

// Field opsional di CreateArticleDto yang punya MinLength(1): string kosong
// dari form draft dianggap "tidak diisi", bukan error.
const optionalEmptyToOmit = new Set(['seoTitle', 'seoDescription', 'bannerId']);

const draftSummarySelect = {
  id: true,
  articleId: true,
  title: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ArticleDraftSelect;

function toDraftPayload(input: SaveArticleDraftDto) {
  const payload: Record<string, Prisma.InputJsonValue | null> = {};
  for (const key of articleDraftFields) {
    const value = input[key];
    if (value !== undefined) payload[key] = value;
  }
  const { faq } = input;
  if (faq !== undefined) {
    payload.faq =
      faq === null
        ? null
        : {
            ...(faq.subtitle === undefined ? {} : { subtitle: faq.subtitle }),
            ...(faq.description === undefined
              ? {}
              : { description: faq.description }),
            ...(faq.items === undefined
              ? {}
              : {
                  items: faq.items.map(({ question, answerHtml }) => ({
                    ...(question === undefined ? {} : { question }),
                    ...(answerHtml === undefined ? {} : { answerHtml }),
                  })),
                }),
          };
  }
  return payload;
}

function draftTitleOf(payload: Prisma.InputJsonObject) {
  const title = payload.title;
  return typeof title === 'string' ? title.trim().slice(0, 180) || null : null;
}

@Injectable()
export class ArticleDraftService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly articles: ArticleService,
  ) {}

  async createDraft(authorId: string, input: SaveArticleDraftDto) {
    const payload = toDraftPayload(input);
    const draft = await this.prisma.$transaction(async (db) => {
      await lockArticleMediaReferences(db, 'write-reference');
      return db.articleDraft.create({
        data: { authorId, title: draftTitleOf(payload), payload },
      });
    });
    return toDraftResponse(draft);
  }

  async listDrafts(authorId: string) {
    return this.prisma.articleDraft.findMany({
      where: { authorId },
      select: draftSummarySelect,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
  }

  async getDraft(authorId: string, draftId: string) {
    const draft = await this.findOwnedDraftOrThrow(authorId, draftId);
    const payload = draftPayloadObject(draft.payload);
    const bodyHtml =
      typeof payload.bodyHtml === 'string' ? payload.bodyHtml : '';
    const mediaIds = new Set<string>();
    if (
      typeof payload.coverMediaId === 'string' &&
      isUUID(payload.coverMediaId, '4')
    )
      mediaIds.add(payload.coverMediaId);
    for (const match of bodyHtml.matchAll(/data-media-id=["']([^"']+)["']/g))
      if (isUUID(match[1], '4')) mediaIds.add(match[1]);
    const media = mediaIds.size
      ? await this.prisma.mediaAsset.findMany({
          where: { id: { in: [...mediaIds] }, uploadedById: authorId },
        })
      : [];
    const mediaById = new Map(media.map((item) => [item.id, item]));
    const cover =
      typeof payload.coverMediaId === 'string'
        ? mediaById.get(payload.coverMediaId)
        : undefined;
    if (cover) payload.cover = toMediaResponse(cover);
    const category =
      typeof payload.categoryId === 'string' && isUUID(payload.categoryId, '4')
        ? await this.prisma.articleCategory.findUnique({
            where: { id: payload.categoryId },
          })
        : null;
    if (category) payload.category = toTaxonomyResponse(category);
    const tagIds = Array.isArray(payload.tagIds)
      ? payload.tagIds.filter(
          (id): id is string => typeof id === 'string' && isUUID(id, '4'),
        )
      : [];
    const tags = tagIds.length
      ? await this.prisma.articleTag.findMany({ where: { id: { in: tagIds } } })
      : [];
    payload.tags = tags.map(toTaxonomyResponse);
    const banner =
      typeof payload.bannerId === 'string' && isUUID(payload.bannerId, '4')
        ? await this.prisma.articleBanner.findFirst({
            where: { id: payload.bannerId },
            include: bannerInclude,
          })
        : null;
    if (banner) payload.banner = toBannerResponse(banner);
    if (bodyHtml) {
      payload.bodyHtml = bodyHtml.replace(
        /<img\b([^>]*?)data-media-id=["']([^"']+)["']([^>]*)>/gi,
        (tag, before: string, id: string, after: string) => {
          const asset = mediaById.get(id);
          if (!asset) return tag;
          const withoutSrc = `${before}${after}`.replace(
            /\s+src=["'][^"']*["']/i,
            '',
          );
          return `<img${withoutSrc} src="${asset.publicUrl}" data-media-id="${id}">`;
        },
      );
    }
    return { ...toDraftResponse(draft), payload };
  }

  /** Autosave / simpan: replace payload penuh dengan optimistic locking. */
  async updateDraft(
    authorId: string,
    draftId: string,
    input: UpdateArticleDraftDto,
  ) {
    const payload = toDraftPayload(input);
    try {
      const draft = await this.prisma.$transaction(async (db) => {
        await lockArticleMediaReferences(db, 'write-reference');
        if (input.faq === undefined) {
          const existing = await db.articleDraft.findUniqueOrThrow({
            where: { id: draftId, authorId, version: input.version },
            select: { payload: true },
          });
          const previous = existing.payload;
          if (
            previous &&
            typeof previous === 'object' &&
            !Array.isArray(previous) &&
            previous.faq !== undefined
          ) {
            payload.faq = previous.faq;
          }
        }
        return db.articleDraft.update({
          where: { id: draftId, authorId, version: input.version },
          data: {
            title: draftTitleOf(payload),
            payload,
            version: { increment: 1 },
          },
        });
      });
      return toDraftResponse(draft);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        // 404 kalau draft tidak ada / bukan milik user, selain itu 409.
        await this.findOwnedDraftOrThrow(authorId, draftId);
        throw this.draftVersionConflict();
      }
      throw error;
    }
  }

  async deleteDraft(authorId: string, draftId: string) {
    const result = await this.prisma.articleDraft.deleteMany({
      where: { id: draftId, authorId },
    });
    if (result.count === 0) throw new NotFoundException('Draft not found');
  }

  /**
   * Buat draft revisi dari artikel yang sudah publish. Idempoten: kalau draft
   * revisinya sudah ada, draft itu yang dikembalikan.
   */
  async createDraftFromArticle(authorId: string, articleId: string) {
    try {
      return await this.prisma.$transaction(async (db) => {
        await lockArticleMediaReferences(db, 'write-reference');
        const article = await db.article.findFirst({
          where: { id: articleId, authorId },
          include: { tags: { select: { tagId: true } }, draft: true },
        });
        if (!article) throw new NotFoundException('Article not found');
        if (article.draft) return toDraftResponse(article.draft);

        const payload: Prisma.InputJsonObject = {
          title: article.title,
          slug: article.slug,
          metaDescription: article.metaDescription,
          seoTitle: article.seoTitle,
          seoDescription: article.seoDescription,
          seoKeywords: article.seoKeywords,
          coverMediaId: article.coverMediaId,
          coverImageAlt: article.coverImageAlt,
          bodyHtml: article.bodyHtml,
          faq: readArticleFaq(article.faq),
          keyPoints: article.keyPoints,
          categoryId: article.categoryId,
          tagIds: article.tags.map((assignment) => assignment.tagId),
          bannerId: article.bannerId,
        };
        const draft = await db.articleDraft.create({
          data: {
            authorId,
            articleId,
            baseArticleRevision: article.revision,
            title: article.title,
            payload,
          },
        });
        return toDraftResponse(draft);
      });
    } catch (error) {
      // Dua request bersamaan: yang kalah balapan mengembalikan draft pemenang.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.articleDraft.findUnique({
          where: { articleId },
        });
        if (existing) return toDraftResponse(existing);
      }
      throw error;
    }
  }

  /**
   * Validasi penuh + publish. Artikel dibuat/diupdate dan draft dihapus dalam
   * satu transaksi, jadi tidak ada kondisi "artikel terbit tapi draft masih ada".
   */
  async publishDraft(
    authorId: string,
    draftId: string,
    { version, scheduledAt }: PublishArticleDraftDto,
  ) {
    const draft = await this.findOwnedDraftOrThrow(authorId, draftId);
    if (draft.version !== version) throw this.draftVersionConflict();

    if (draft.articleId && scheduledAt !== undefined) {
      throw fieldValidationException({ scheduledAt: ['NEW_ARTICLE_ONLY'] });
    }
    if (draft.articleId && draft.baseArticleRevision === null) {
      throw articleRevisionConflict();
    }
    const input = await this.validateDraftPayload(draft.payload);

    return this.prisma.$transaction(async (transaction) => {
      await lockArticleMediaReferences(transaction, 'write-reference');
      const removed = await transaction.articleDraft.deleteMany({
        where: { id: draftId, authorId, version },
      });
      // Draft berubah di antara baca dan hapus: batalkan seluruh publish.
      if (removed.count !== 1) throw this.draftVersionConflict();
      const article = draft.articleId
        ? await this.articles.updateArticle(
            authorId,
            draft.articleId,
            input,
            transaction,
            draft.baseArticleRevision ?? undefined,
          )
        : await this.articles.createArticle(
            authorId,
            input,
            scheduledAt,
            transaction,
          );
      return article;
    });
  }

  private async findOwnedDraftOrThrow(authorId: string, draftId: string) {
    const draft = await this.prisma.articleDraft.findFirst({
      where: { id: draftId, authorId },
    });
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }

  private draftVersionConflict() {
    return new ConflictException({
      code: 'ARTICLE_DRAFT_VERSION_CONFLICT',
      message: 'Draft has been changed since you last loaded it',
    });
  }

  /** Payload draft yang longgar -> CreateArticleDto yang divalidasi ketat. */
  private async validateDraftPayload(payload: Prisma.JsonValue) {
    const source =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? payload
        : {};
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
      if (key !== 'faq' && value === null) continue;
      if (value === '' && optionalEmptyToOmit.has(key)) continue;
      cleaned[key] = value;
    }
    const dto = plainToInstance(CreateArticleDto, cleaned);
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
    });
    // Preserve legacy handling of unknown top-level form keys; FAQ children are strict.
    const relevant = errors.filter(
      (error) => !error.constraints?.whitelistValidation,
    );
    if (relevant.length > 0) {
      throw validationException(relevant);
    }
    return dto;
  }
}
