import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import sanitizeHtml from 'sanitize-html';
import {
  MediaKind,
  Prisma,
  type ArticleDraft,
} from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { ArticleMediaService } from './article-media.service.js';
import {
  articleInclude,
  articleCardSelect,
  toMediaResponse,
  toArticleCardResponse,
  toArticleResponse,
  toBannerResponse,
  toTaxonomyResponse,
} from './article-response.mapper.js';
import { CreateArticleDto } from './dto/create-article.dto.js';
import type { CreateBannerDto } from './dto/create-banner.dto.js';
import {
  articleDraftFields,
  type SaveArticleDraftDto,
  type UpdateArticleDraftDto,
} from './dto/save-article-draft.dto.js';
import type { UpdateTaxonomyDto } from './dto/update-taxonomy.dto.js';
import type { CreateTaxonomyDto } from './dto/create-taxonomy.dto.js';
import type {
  ArticleHomepageQueryDto,
  ArticleQueryDto,
} from './dto/article-query.dto.js';

const allowedBodyTags = [
  'p',
  'h2',
  'h3',
  'strong',
  'em',
  'br',
  'img',
  'a',
  'ul',
  'ol',
  'li',
  'table',
  'tbody',
  'tr',
  'th',
  'td',
] as const;
const textAlignStyle =
  /^\s*text-align:\s*(left|center|right|justify)\s*;?\s*$/i;
const allowedTextAlignStyles = {
  p: { 'text-align': [/^(left|center|right|justify)$/] },
  h2: { 'text-align': [/^(left|center|right|justify)$/] },
  h3: { 'text-align': [/^(left|center|right|justify)$/] },
};

function isSafeArticleHref(href: string | undefined) {
  if (!href || /\s/.test(href) || href.startsWith('//')) return false;
  if (href.startsWith('/')) return true;
  try {
    const url = new URL(href);
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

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

function toDraftPayload(input: SaveArticleDraftDto): Prisma.InputJsonObject {
  const payload: Record<string, Prisma.InputJsonValue | null> = {};
  for (const key of articleDraftFields) {
    const value = input[key];
    if (value !== undefined) payload[key] = value;
  }
  return payload;
}

function draftTitleOf(payload: Prisma.InputJsonObject) {
  const title = payload.title;
  return typeof title === 'string' ? title.trim().slice(0, 180) || null : null;
}

function toDraftResponse(draft: ArticleDraft) {
  return {
    id: draft.id,
    articleId: draft.articleId,
    title: draft.title,
    payload: draft.payload as Record<string, unknown>,
    version: draft.version,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

function toDraftFieldErrors(errors: ValidationError[]) {
  const fields: Record<string, Array<'REQUIRED' | 'INVALID_FORMAT'>> = {};
  for (const error of errors) {
    const value: unknown = error.value;
    const missing =
      value === undefined ||
      value === null ||
      value === '' ||
      (Array.isArray(value) && value.length === 0);
    fields[error.property] = [missing ? 'REQUIRED' : 'INVALID_FORMAT'];
  }
  return fields;
}

@Injectable()
export class ArticleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: ArticleMediaService,
  ) {}

  async listPublishedArticles(query: ArticleQueryDto) {
    return this.prisma.$transaction(
      (transaction) => this.readArticlePage(transaction, query, new Date()),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getHomepage(query: ArticleHomepageQueryDto) {
    const publishedAt = { lte: new Date() };
    return this.prisma.$transaction(
      async (transaction) => {
        const latest = await transaction.article.findMany({
          where: { publishedAt },
          select: articleCardSelect,
          orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
          take: 5,
        });
        const categories = await transaction.articleCategory.findMany({
          where: { articles: { some: { publishedAt } } },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            name: true,
            slug: true,
            articles: {
              where: { publishedAt },
              select: articleCardSelect,
              orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
              take: 6,
            },
            _count: { select: { articles: { where: { publishedAt } } } },
          },
        });
        const allArticles = await this.readArticlePage(
          transaction,
          query,
          publishedAt.lte,
        );
        const popular = latest.map(toArticleCardResponse);
        return {
          featured: popular.slice(0, 3),
          popular,
          categories: categories.map((category) => ({
            category: toTaxonomyResponse(category),
            items: category.articles.map(toArticleCardResponse),
            pagination: {
              page: 1,
              limit: 6,
              total: category._count.articles,
              totalPages: Math.ceil(category._count.articles / 6),
            },
          })),
          allArticles,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async readArticlePage(
    transaction: Prisma.TransactionClient,
    query: ArticleQueryDto,
    publishedAt: Date,
  ) {
    const search = query.q?.trim().replace(/[\\%_]/g, '\\$&');
    const where: Prisma.ArticleWhereInput = {
      publishedAt: { lte: publishedAt },
      category: query.category ? { slug: query.category } : undefined,
      tags: query.tag ? { some: { tag: { slug: query.tag } } } : undefined,
      author: query.author
        ? { authorProfile: { slug: query.author } }
        : undefined,
      OR: search
        ? [
            { title: { contains: search, mode: 'insensitive' } },
            {
              tags: {
                some: {
                  tag: { name: { contains: search, mode: 'insensitive' } },
                },
              },
            },
          ]
        : undefined,
    };
    const articles = await transaction.article.findMany({
      where,
      select: articleCardSelect,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    const total = await transaction.article.count({ where });
    return {
      items: articles.map(toArticleCardResponse),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getPublishedArticle(slug: string) {
    const article = await this.prisma.article.findFirst({
      where: { slug, publishedAt: { lte: new Date() } },
      include: articleInclude,
    });
    if (!article) throw new NotFoundException('Article not found');
    return {
      ...toArticleResponse(article),
      bodyHtml: article.bodyHtml,
      updatedAt: article.updatedAt,
    };
  }

  async uploadArticleAsset(
    uploadedById: string,
    kind: MediaKind,
    file: Express.Multer.File | undefined,
  ) {
    return this.media.createAsset(uploadedById, kind, file);
  }

  async listCategories() {
    const values = await this.prisma.articleCategory.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return values.map(toTaxonomyResponse);
  }

  async createCategory(input: CreateTaxonomyDto) {
    return this.createTaxonomy('category', input.name);
  }

  async listTags() {
    const values = await this.prisma.articleTag.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return values.map(toTaxonomyResponse);
  }

  async createTag(input: CreateTaxonomyDto) {
    return this.createTaxonomy('tag', input.name);
  }

  async listBanners() {
    const values = await this.prisma.articleBanner.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      include: { image: true },
    });
    return values.map(toBannerResponse);
  }

  async createBanner(
    createdById: string,
    input: CreateBannerDto,
    file: Express.Multer.File | undefined,
  ) {
    const uploaded = await this.media.uploadImage(
      MediaKind.BANNER_ILLUSTRATION,
      file,
    );
    try {
      const banner = await this.prisma.$transaction(async (transaction) => {
        const image = await transaction.mediaAsset.create({
          data: {
            ...uploaded,
            kind: MediaKind.BANNER_ILLUSTRATION,
            uploadedById: createdById,
          },
        });
        return transaction.articleBanner.create({
          data: {
            title: input.title.trim(),
            description: input.description.trim(),
            imageMediaId: image.id,
            createdById,
          },
          include: { image: true },
        });
      });
      return toBannerResponse(banner);
    } catch (error) {
      await this.media.discard(uploaded.objectKey);
      throw error;
    }
  }

  async updateBanner(
    updatedById: string,
    bannerId: string,
    input: CreateBannerDto,
    file: Express.Multer.File | undefined,
  ) {
    const existing = await this.prisma.articleBanner.findUnique({
      where: { id: bannerId },
      include: { image: true },
    });
    if (!existing) throw new NotFoundException('Article banner not found');

    const uploaded = file
      ? await this.media.uploadImage(MediaKind.BANNER_ILLUSTRATION, file)
      : undefined;
    try {
      const banner = await this.prisma.$transaction(async (transaction) => {
        const image = uploaded
          ? await transaction.mediaAsset.create({
              data: {
                ...uploaded,
                kind: MediaKind.BANNER_ILLUSTRATION,
                uploadedById: updatedById,
              },
            })
          : undefined;
        const updated = await transaction.articleBanner.update({
          where: { id: bannerId },
          data: {
            title: input.title.trim(),
            description: input.description.trim(),
            ...(image ? { imageMediaId: image.id } : {}),
          },
          include: { image: true },
        });
        if (image) {
          await transaction.mediaAsset.delete({
            where: { id: existing.imageMediaId },
          });
        }
        return updated;
      });
      if (uploaded) await this.media.discard(existing.image.objectKey);
      return toBannerResponse(banner);
    } catch (error) {
      if (uploaded) await this.media.discard(uploaded.objectKey);
      throw error;
    }
  }

  async deleteBanner(bannerId: string) {
    try {
      await this.prisma.articleBanner.delete({ where: { id: bannerId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Article banner not found');
        }
        if (error.code === 'P2003') {
          throw new ConflictException({
            code: 'BANNER_IN_USE',
            message: 'Banner is still used by one or more articles',
          });
        }
      }
      throw error;
    }
  }

  async createArticle(
    authorId: string,
    input: CreateArticleDto,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const prepared = await this.prepareArticleFields(authorId, input);
    try {
      const article = await db.article.create({
        data: {
          ...prepared.fields,
          tags: {
            create: prepared.tagIds.map((tagId) => ({ tagId })),
          },
        },
        include: articleInclude,
      });
      return toArticleResponse(article);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'ARTICLE_SLUG_CONFLICT',
          message: 'Article slug is already in use',
        });
      }
      throw error;
    }
  }

  async updateArticle(
    authorId: string,
    articleId: string,
    input: CreateArticleDto,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const prepared = await this.prepareArticleFields(authorId, input);
    await this.findOwnedArticleOrThrow(authorId, articleId);
    try {
      const article = await db.article.update({
        where: { id: articleId },
        data: {
          ...prepared.fields,
          tags: {
            deleteMany: {},
            create: prepared.tagIds.map((tagId) => ({ tagId })),
          },
        },
        include: articleInclude,
      });
      return toArticleResponse(article);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'ARTICLE_SLUG_CONFLICT',
          message: 'Article slug is already in use',
        });
      }
      throw error;
    }
  }

  async deleteArticle(authorId: string, articleId: string) {
    await this.findOwnedArticleOrThrow(authorId, articleId);
    await this.prisma.article.delete({ where: { id: articleId } });
  }

  async createDraft(authorId: string, input: SaveArticleDraftDto) {
    const payload = toDraftPayload(input);
    const draft = await this.prisma.articleDraft.create({
      data: { authorId, title: draftTitleOf(payload), payload },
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

  async listCmsArticles(authorId: string, query: ArticleQueryDto) {
    const [articles, drafts, categories, tags] = await Promise.all([
      this.prisma.article.findMany({
        where: {
          authorId,
          category: query.category ? { slug: query.category } : undefined,
          OR: query.q ? [{ title: { contains: query.q.trim(), mode: 'insensitive' } }] : undefined,
        },
        select: articleCardSelect,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.articleDraft.findMany({
        where: { authorId },
        include: {
          author: { select: { id: true, firstName: true, lastName: true, authorProfile: { select: { slug: true } } } },
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.articleCategory.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
      this.prisma.articleTag.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
    ]);
    const categoryById = new Map(categories.map((item) => [item.id, item]));
    const tagsById = new Map(tags.map((item) => [item.id, item]));
    const bannerIds = drafts.flatMap((draft) => {
      const payload = draft.payload;
      return typeof payload === 'object' && payload !== null && !Array.isArray(payload) && typeof payload.bannerId === 'string'
        ? [payload.bannerId]
        : [];
    });
    const [media, banners] = await Promise.all([
      this.prisma.mediaAsset.findMany({
        where: {
          uploadedById: authorId,
          kind: MediaKind.ARTICLE_COVER,
          id: { in: drafts.flatMap((draft) => {
            const payload = draft.payload;
            return typeof payload === 'object' && payload !== null && !Array.isArray(payload) && typeof payload.coverMediaId === 'string'
              ? [payload.coverMediaId]
              : [];
          }) },
        },
      }),
      bannerIds.length
        ? this.prisma.articleBanner.findMany({ where: { id: { in: bannerIds }, createdById: authorId }, include: { image: true } })
        : [],
    ]);
    const mediaById = new Map(media.map((item) => [item.id, item]));
    const bannersById = new Map(banners.map((item) => [item.id, item]));
    const categoryId = categories.find((item) => item.slug === query.category)?.id;
    const matchingDrafts = drafts.filter((draft) => {
      const payload = draft.payload;
      const categoryMatch = !query.category || (
        typeof payload === 'object' && payload !== null && !Array.isArray(payload)
        && payload.categoryId === categoryId
      );
      const searchMatch = !query.q || (draft.title ?? '').toLowerCase().includes(query.q.trim().toLowerCase());
      return categoryMatch && searchMatch;
    });
    const items = [
      ...articles.map((article) => ({ ...toArticleCardResponse(article), status: 'PUBLISHED' as const })),
      ...matchingDrafts.map((draft) => {
        const payload = draft.payload && typeof draft.payload === 'object' && !Array.isArray(draft.payload)
          ? draft.payload as Record<string, unknown>
          : {};
        const coverMediaId = typeof payload.coverMediaId === 'string' ? payload.coverMediaId : null;
        const categoryId = typeof payload.categoryId === 'string' ? payload.categoryId : null;
        const tagIds = Array.isArray(payload.tagIds) ? payload.tagIds.filter((id): id is string => typeof id === 'string') : [];
        const cover = coverMediaId ? mediaById.get(coverMediaId) : undefined;
        const category = categoryId ? categoryById.get(categoryId) : undefined;
        const bannerId = typeof payload.bannerId === 'string' ? payload.bannerId : null;
        const banner = bannerId ? bannersById.get(bannerId) : undefined;
        const tags = tagIds.flatMap((tagId) => {
          const tag = tagsById.get(tagId);
          return tag ? [toTaxonomyResponse(tag)] : [];
        });
        return {
          id: draft.id,
          articleId: draft.articleId,
          title: draft.title,
          slug: typeof payload.slug === 'string' ? payload.slug : '',
          updatedAt: draft.updatedAt,
          publishedAt: null,
          cover: cover ? toMediaResponse(cover) : null,
          coverImageAlt: typeof payload.coverImageAlt === 'string' ? payload.coverImageAlt : '',
          category: category ? toTaxonomyResponse(category) : null,
          tags,
          banner: banner ? toBannerResponse(banner) : null,
          author: {
            id: draft.author.id,
            name: [draft.author.firstName, draft.author.lastName].filter(Boolean).join(' '),
            slug: draft.author.authorProfile?.slug ?? '',
          },
          version: draft.version,
          createdAt: draft.createdAt,
          status: 'DRAFT' as const,
        };
      }),
    ].sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime());
    return {
      items: items.slice((query.page - 1) * query.limit, query.page * query.limit),
      pagination: { page: query.page, limit: query.limit, total: items.length, totalPages: Math.ceil(items.length / query.limit) },
      stats: {
        draft: drafts.length,
        published: articles.length,
        categories: categories.map(({ id, name }) => ({
          id,
          name,
          published: articles.filter((article) => article.category.id === id).length,
          drafts: drafts.filter((draft) => {
            const payload = draft.payload;
            return typeof payload === 'object' && payload !== null && !Array.isArray(payload) && payload.categoryId === id;
          }).length,
        })),
      },
    };
  }

  async getDraft(authorId: string, draftId: string) {
    const draft = await this.findOwnedDraftOrThrow(authorId, draftId);
    const payload = draft.payload && typeof draft.payload === 'object' && !Array.isArray(draft.payload)
      ? { ...draft.payload } as Record<string, unknown>
      : {};
    const bodyHtml = typeof payload.bodyHtml === 'string' ? payload.bodyHtml : '';
    const mediaIds = new Set<string>();
    if (typeof payload.coverMediaId === 'string') mediaIds.add(payload.coverMediaId);
    for (const match of bodyHtml.matchAll(/data-media-id=["']([^"']+)["']/g)) mediaIds.add(match[1]);
    const media = mediaIds.size
      ? await this.prisma.mediaAsset.findMany({ where: { id: { in: [...mediaIds] }, uploadedById: authorId } })
      : [];
    const mediaById = new Map(media.map((item) => [item.id, item]));
    const cover = typeof payload.coverMediaId === 'string' ? mediaById.get(payload.coverMediaId) : undefined;
    if (cover) payload.cover = toMediaResponse(cover);
    const category = typeof payload.categoryId === 'string'
      ? await this.prisma.articleCategory.findUnique({ where: { id: payload.categoryId } })
      : null;
    if (category) payload.category = toTaxonomyResponse(category);
    const tagIds = Array.isArray(payload.tagIds) ? payload.tagIds.filter((id): id is string => typeof id === 'string') : [];
    const tags = tagIds.length ? await this.prisma.articleTag.findMany({ where: { id: { in: tagIds } } }) : [];
    payload.tags = tags.map(toTaxonomyResponse);
    const banner = typeof payload.bannerId === 'string'
      ? await this.prisma.articleBanner.findFirst({
          where: { id: payload.bannerId, createdById: authorId },
          include: { image: true },
        })
      : null;
    if (banner) payload.banner = toBannerResponse(banner);
    if (bodyHtml) {
      payload.bodyHtml = bodyHtml.replace(/<img\b([^>]*?)data-media-id=["']([^"']+)["']([^>]*)>/gi, (tag, before: string, id: string, after: string) => {
        const asset = mediaById.get(id);
        if (!asset) return tag;
        const withoutSrc = `${before}${after}`.replace(/\s+src=["'][^"']*["']/i, '');
        return `<img${withoutSrc} src="${asset.publicUrl}" data-media-id="${id}">`;
      });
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
      const draft = await this.prisma.articleDraft.update({
        where: { id: draftId, authorId, version: input.version },
        data: {
          title: draftTitleOf(payload),
          payload,
          version: { increment: 1 },
        },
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
    const article = await this.prisma.article.findFirst({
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
      keyPoints: article.keyPoints,
      categoryId: article.categoryId,
      tagIds: article.tags.map((assignment) => assignment.tagId),
      bannerId: article.bannerId,
    };
    try {
      const draft = await this.prisma.articleDraft.create({
        data: { authorId, articleId, title: article.title, payload },
      });
      return toDraftResponse(draft);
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
  async publishDraft(authorId: string, draftId: string, version: number) {
    const draft = await this.findOwnedDraftOrThrow(authorId, draftId);
    if (draft.version !== version) throw this.draftVersionConflict();

    const input = await this.validateDraftPayload(draft.payload);

    return this.prisma.$transaction(async (transaction) => {
      const article = draft.articleId
        ? await this.updateArticle(
            authorId,
            draft.articleId,
            input,
            transaction,
          )
        : await this.createArticle(authorId, input, transaction);
      const removed = await transaction.articleDraft.deleteMany({
        where: { id: draftId, authorId, version },
      });
      // Draft berubah di antara baca dan hapus: batalkan seluruh publish.
      if (removed.count !== 1) throw this.draftVersionConflict();
      return article;
    });
  }

  private async findOwnedArticleOrThrow(authorId: string, articleId: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, authorId },
      select: { id: true },
    });
    if (!article) throw new NotFoundException('Article not found');
    return article;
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
      if (value === null) continue;
      if (value === '' && optionalEmptyToOmit.has(key)) continue;
      cleaned[key] = value;
    }
    const dto = plainToInstance(CreateArticleDto, cleaned);
    const errors = await validate(dto, {
      whitelist: true,
      forbidUnknownValues: true,
    });
    if (errors.length > 0) {
      throw fieldValidationException(toDraftFieldErrors(errors));
    }
    return dto;
  }

  private async prepareArticleFields(
    authorId: string,
    input: CreateArticleDto,
  ) {
    const title = input.title.trim();
    const keyPoints = input.keyPoints.map((point) => point.trim());
    const seoTitle = input.seoTitle?.trim();
    const seoDescription = input.seoDescription?.trim();
    const seoKeywords = input.seoKeywords?.map((keyword) => keyword.trim());
    if (input.seoTitle !== undefined && !seoTitle) {
      throw fieldValidationException({ seoTitle: ['REQUIRED'] });
    }
    if (input.seoDescription !== undefined && !seoDescription) {
      throw fieldValidationException({ seoDescription: ['REQUIRED'] });
    }
    if (seoKeywords?.some((keyword) => !keyword)) {
      throw fieldValidationException({ seoKeywords: ['REQUIRED'] });
    }
    if (keyPoints.some((point) => !point)) {
      throw fieldValidationException({ keyPoints: ['REQUIRED'] });
    }

    const [author, cover, category, tags, selectedBanner] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: authorId },
        include: { authorProfile: true },
      }),
      this.prisma.mediaAsset.findFirst({
        where: {
          id: input.coverMediaId,
          uploadedById: authorId,
          kind: MediaKind.ARTICLE_COVER,
        },
      }),
      this.prisma.articleCategory.findUnique({
        where: { id: input.categoryId },
      }),
      this.prisma.articleTag.findMany({
        where: { id: { in: input.tagIds } },
      }),
      input.bannerId
        ? this.prisma.articleBanner.findUnique({
            where: { id: input.bannerId },
          })
        : this.prisma.articleBanner.findFirst({
            where: { isDefault: true },
          }),
    ]);

    if (!author?.authorProfile) {
      throw new ConflictException({
        code: 'AUTHOR_PROFILE_REQUIRED',
        message: 'Set up the author profile before publishing an article',
      });
    }
    if (!cover) {
      throw fieldValidationException({ coverMediaId: ['INVALID_REFERENCE'] });
    }
    if (!category) {
      throw fieldValidationException({ categoryId: ['INVALID_REFERENCE'] });
    }
    if (tags.length !== input.tagIds.length) {
      throw fieldValidationException({ tagIds: ['INVALID_REFERENCE'] });
    }
    if (!selectedBanner) {
      if (input.bannerId) {
        throw fieldValidationException({ bannerId: ['INVALID_REFERENCE'] });
      }
      throw new ConflictException({
        code: 'DEFAULT_BANNER_NOT_CONFIGURED',
        message: 'A default article banner has not been configured',
      });
    }

    const bodyHtml = await this.sanitizeBody(authorId, input.bodyHtml);
    return {
      tagIds: tags.map((tag) => tag.id),
      fields: {
        slug: input.slug,
        title,
        metaDescription: input.metaDescription.trim(),
        seoTitle: seoTitle ?? null,
        seoDescription: seoDescription ?? null,
        seoKeywords: seoKeywords ?? [],
        coverMediaId: cover.id,
        coverImageAlt: input.coverImageAlt.trim(),
        bodyHtml,
        keyPoints,
        categoryId: category.id,
        bannerId: selectedBanner.id,
        authorId,
      },
    };
  }

  private async createTaxonomy(type: 'category' | 'tag', rawName: string) {
    const data = this.buildTaxonomyIdentity(rawName);
    try {
      const value =
        type === 'category'
          ? await this.prisma.articleCategory.create({ data })
          : await this.prisma.articleTag.create({ data });
      return toTaxonomyResponse(value);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: `${type.toUpperCase()}_CONFLICT`,
          message: `${type === 'category' ? 'Category' : 'Tag'} already exists`,
        });
      }
      throw error;
    }
  }

  async updateCategory(categoryId: string, input: UpdateTaxonomyDto) {
    const data = this.buildTaxonomyIdentity(input.name);
    try {
      const value = await this.prisma.articleCategory.update({
        where: { id: categoryId },
        data,
      });
      return toTaxonomyResponse(value);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Category not found');
        }
        if (error.code === 'P2002') {
          throw new ConflictException({
            code: 'CATEGORY_CONFLICT',
            message: 'Category already exists',
          });
        }
      }
      throw error;
    }
  }

  async updateTag(tagId: string, input: UpdateTaxonomyDto) {
    const data = this.buildTaxonomyIdentity(input.name);
    try {
      const value = await this.prisma.articleTag.update({
        where: { id: tagId },
        data,
      });
      return toTaxonomyResponse(value);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Tag not found');
        }
        if (error.code === 'P2002') {
          throw new ConflictException({
            code: 'TAG_CONFLICT',
            message: 'Tag already exists',
          });
        }
      }
      throw error;
    }
  }

  async deleteTag(tagId: string) {
    try {
      await this.prisma.articleTag.delete({ where: { id: tagId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Tag not found');
        }
        if (error.code === 'P2003') {
          throw new ConflictException({
            code: 'TAG_IN_USE',
            message: 'Tag is still used by one or more articles',
          });
        }
      }
      throw error;
    }
  }

  async deleteCategory(categoryId: string) {
    try {
      await this.prisma.articleCategory.delete({ where: { id: categoryId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Category not found');
        }
        if (error.code === 'P2003') {
          throw new ConflictException({
            code: 'CATEGORY_IN_USE',
            message: 'Category is still used by one or more articles',
          });
        }
      }
      throw error;
    }
  }

  private async sanitizeBody(authorId: string, rawHtml: string) {
    const tagNames = [...rawHtml.matchAll(/<\/?\s*([a-zA-Z0-9-]+)/g)].map(
      (match) => match[1]!.toLocaleLowerCase('en-US'),
    );
    if (
      tagNames.some(
        (tag) => !(allowedBodyTags as readonly string[]).includes(tag),
      ) ||
      /\son[a-z]+\s*=/i.test(rawHtml)
    ) {
      throw fieldValidationException({ bodyHtml: ['UNSUPPORTED_HTML'] });
    }

    let invalidFormatting = false;
    const preliminary = sanitizeHtml(rawHtml, {
      allowedTags: [...allowedBodyTags],
      allowedAttributes: {
        p: ['style'],
        h2: ['style'],
        h3: ['style'],
        a: ['href'],
        img: ['data-media-id', 'alt'],
      },
      allowedStyles: allowedTextAlignStyles,
      allowedSchemes: ['http', 'https'],
      allowProtocolRelative: false,
      enforceHtmlBoundary: true,
      transformTags: {
        '*': (tagName, attribs) => {
          if (
            ('style' in attribs &&
              (!['p', 'h2', 'h3'].includes(tagName) ||
                !textAlignStyle.test(attribs.style))) ||
            (tagName === 'a' && !isSafeArticleHref(attribs.href))
          ) {
            invalidFormatting = true;
          }
          return { tagName, attribs };
        },
      },
    });
    if (invalidFormatting) {
      throw fieldValidationException({ bodyHtml: ['UNSUPPORTED_HTML'] });
    }
    const mediaIds = [...preliminary.matchAll(/data-media-id="([^"]+)"/g)].map(
      (match) => match[1]!,
    );
    const uniqueMediaIds = [...new Set(mediaIds)];
    const media = uniqueMediaIds.length
      ? await this.prisma.mediaAsset.findMany({
          where: {
            id: { in: uniqueMediaIds },
            uploadedById: authorId,
            kind: MediaKind.ARTICLE_BODY,
          },
        })
      : [];
    if (media.length !== uniqueMediaIds.length) {
      throw fieldValidationException({ bodyHtml: ['INVALID_MEDIA_REFERENCE'] });
    }
    const mediaById = new Map(media.map((item) => [item.id, item]));

    let invalidImage = false;
    const bodyHtml = sanitizeHtml(preliminary, {
      allowedTags: [...allowedBodyTags],
      allowedAttributes: {
        p: ['style'],
        h2: ['style'],
        h3: ['style'],
        a: ['href', 'target', 'rel'],
        img: [
          'data-media-id',
          'src',
          'alt',
          'width',
          'height',
          'loading',
          'decoding',
        ],
      },
      allowedStyles: allowedTextAlignStyles,
      allowedSchemes: ['http', 'https'],
      allowProtocolRelative: false,
      enforceHtmlBoundary: true,
      transformTags: {
        a: (_tagName, attribs) => ({
          tagName: 'a',
          attribs: {
            href: attribs.href,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
        }),
        img: (_tagName, attribs) => {
          const id = attribs['data-media-id'];
          const item = id ? mediaById.get(id) : undefined;
          const alt = attribs.alt?.trim();
          if (!item || !alt) {
            invalidImage = true;
            return {
              tagName: 'img',
              attribs: {} as Record<string, string>,
            };
          }
          return {
            tagName: 'img',
            attribs: {
              'data-media-id': item.id,
              src: item.publicUrl,
              alt,
              width: String(item.width),
              height: String(item.height),
              loading: 'lazy',
              decoding: 'async',
            },
          };
        },
      },
    });
    if (invalidImage) {
      throw fieldValidationException({ bodyHtml: ['INVALID_IMAGE'] });
    }

    const text = sanitizeHtml(bodyHtml, {
      allowedTags: [],
      allowedAttributes: {},
    })
      .replace(/&nbsp;/g, ' ')
      .trim();
    if (!text && mediaIds.length === 0) {
      throw fieldValidationException({ bodyHtml: ['REQUIRED'] });
    }
    return bodyHtml;
  }

  private buildTaxonomyIdentity(rawName: string) {
    const name = rawName.normalize('NFKC').trim().replace(/\s+/g, ' ');
    const normalizedName = name.toLocaleLowerCase('id-ID');
    const slug = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('id-ID')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    if (!slug) throw fieldValidationException({ name: ['INVALID_FORMAT'] });
    return { name, normalizedName, slug };
  }
}