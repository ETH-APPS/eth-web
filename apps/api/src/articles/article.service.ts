import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { MediaKind, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { isArticleCtaLink } from './article-cta-link.js';
import {
  ArticleMediaService,
  type UploadedArticleImage,
} from './article-media.service.js';
import { validateImage } from '../media/validate-image.js';
import { lockArticleMediaReferences } from './article-media-reference-lock.js';
import {
  articleInclude,
  articleCardSelect,
  bannerInclude,
  toArticleCardResponse,
  toArticleResponse,
  toBannerResponse,
  toTaxonomyResponse,
} from './article-response.mapper.js';
import { ArticleBodyService } from './article-body.service.js';
import { sanitizeArticleFaq } from './article-faq.js';
import type {
  CreateArticleDto,
  UpdateArticleDto,
} from './dto/create-article.dto.js';
import type {
  BannerFiles,
  CreateBannerDto,
  UpdateBannerDto,
} from './dto/create-banner.dto.js';
import type { UpdateTaxonomyDto } from './dto/update-taxonomy.dto.js';
import type { CreateTaxonomyDto } from './dto/create-taxonomy.dto.js';
import type {
  ArticleHomepageQueryDto,
  ArticleQueryDto,
} from './dto/article-query.dto.js';

@Injectable()
export class ArticleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: ArticleMediaService,
    private readonly body: ArticleBodyService,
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

  async getCmsArticle(authorId: string, id: string) {
    const article = await this.prisma.article.findFirst({
      where: { id, authorId },
      include: articleInclude,
    });
    if (!article) throw new NotFoundException('Article not found');
    return {
      ...toArticleResponse(article),
      bodyHtml: article.bodyHtml,
      updatedAt: article.updatedAt,
      status:
        article.publishedAt.getTime() > Date.now() ? 'SCHEDULED' : 'PUBLISHED',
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
      include: bannerInclude,
    });
    return values.map(toBannerResponse);
  }

  async createBanner(
    createdById: string,
    input: CreateBannerDto,
    files: BannerFiles | undefined,
  ) {
    return this.saveBanner(createdById, input, files);
  }

  async updateBanner(
    updatedById: string,
    bannerId: string,
    input: UpdateBannerDto,
    files: BannerFiles | undefined,
  ) {
    return this.saveBanner(updatedById, input, files, bannerId);
  }

  private async saveBanner(
    userId: string,
    input: UpdateBannerDto,
    files: BannerFiles | undefined,
    bannerId?: string,
  ) {
    const title = input.title.trim();
    const description = input.description.trim();
    for (const [field, value] of Object.entries({ title, description })) {
      if (!value) throw fieldValidationException({ [field]: ['REQUIRED'] });
    }
    const desktop = files?.image?.[0];
    const mobile = files?.mobileImage?.[0];
    const { removeMobileImage, mobileImageAlt, linkUrl } = input;
    // Match PostgreSQL character counting, including Unicode variation selectors.
    if (linkUrl && Array.from(linkUrl).length > 2048) {
      throw fieldValidationException({ linkUrl: ['MAX_LENGTH'] });
    }
    if (linkUrl && !isArticleCtaLink(linkUrl)) {
      throw fieldValidationException({ linkUrl: ['INVALID_FORMAT'] });
    }
    if (removeMobileImage && mobile) {
      throw fieldValidationException({
        mobileImage: ['CONFLICTS_WITH_REMOVE'],
      });
    }
    if (mobile && !mobileImageAlt) {
      throw fieldValidationException({ mobileImageAlt: ['REQUIRED'] });
    }
    if (
      mobileImageAlt !== undefined &&
      (removeMobileImage || (!bannerId && !mobile))
    ) {
      throw fieldValidationException({
        mobileImageAlt: ['MOBILE_IMAGE_REQUIRED'],
      });
    }
    if (bannerId) {
      const existing = await this.prisma.articleBanner.findUnique({
        where: { id: bannerId },
        select: { mobileImageMediaId: true },
      });
      if (!existing) throw new NotFoundException('Article banner not found');
      if (
        mobileImageAlt !== undefined &&
        !mobile &&
        !existing.mobileImageMediaId
      ) {
        throw fieldValidationException({
          mobileImageAlt: ['MOBILE_IMAGE_REQUIRED'],
        });
      }
    }

    const validatedDesktop =
      desktop || !bannerId ? await validateImage(desktop, 'image') : undefined;
    const validatedMobile = mobile
      ? await validateImage(mobile, 'mobileImage')
      : undefined;

    const uploaded: UploadedArticleImage[] = [];
    const kind = MediaKind.BANNER_ILLUSTRATION;
    const upload = async (
      image: Awaited<ReturnType<typeof validateImage>> | undefined,
    ) => {
      if (!image) return undefined;
      const asset = await this.media.uploadValidatedImage(kind, image);
      uploaded.push(asset);
      return asset;
    };
    const persist = async () => {
      const desktopUpload = await upload(validatedDesktop);
      const mobileUpload = await upload(validatedMobile);
      return this.prisma.$transaction(async (db) => {
        // Serialize replacements against the row (including desktop-only writers).
        // Use the existing exclusive lock before checking non-FK media references.
        const replacesMedia = Boolean(
          bannerId && (desktopUpload || mobileUpload || removeMobileImage),
        );
        if (replacesMedia) await lockArticleMediaReferences(db, 'delete-asset');

        let existing;
        if (bannerId) {
          await db.$queryRaw`SELECT id FROM "ArticleBanner" WHERE id = ${bannerId}::uuid FOR UPDATE`;
          existing = await db.articleBanner.findUnique({
            where: { id: bannerId },
            include: bannerInclude,
          });
          if (!existing)
            throw new NotFoundException('Article banner not found');
          if (
            mobileImageAlt !== undefined &&
            !mobileUpload &&
            !existing.mobileImage
          ) {
            throw fieldValidationException({
              mobileImageAlt: ['MOBILE_IMAGE_REQUIRED'],
            });
          }
        }

        const createAsset = (asset: UploadedArticleImage) =>
          db.mediaAsset.create({
            data: { ...asset, kind, uploadedById: userId },
          });
        const image = desktopUpload
          ? await createAsset(desktopUpload)
          : undefined;
        const mobileImage = mobileUpload
          ? await createAsset(mobileUpload)
          : undefined;
        // Undefined omits the column; never replay a previously read link.
        const text = {
          title,
          description,
          linkUrl: linkUrl === '' ? null : linkUrl,
        };
        const mobileFields = removeMobileImage
          ? { mobileImageMediaId: null, mobileImageAlt: null }
          : { mobileImageMediaId: mobileImage?.id, mobileImageAlt };
        if (!existing) {
          const banner = await db.articleBanner.create({
            data: {
              ...text,
              ...mobileFields,
              imageMediaId: image!.id,
              createdById: userId,
            },
            include: bannerInclude,
          });
          return { banner, discarded: [] };
        }

        const banner = await db.articleBanner.update({
          where: { id: existing.id },
          data: { ...text, ...mobileFields, imageMediaId: image?.id },
          include: bannerInclude,
        });
        const discarded: string[] = [];
        const replaced = [
          image ? existing.image : null,
          mobileImage || removeMobileImage ? existing.mobileImage : null,
        ].filter((asset) => asset !== null);
        for (const asset of replaced) {
          if (discarded.includes(asset.objectKey)) continue;
          if (!(await this.media.isAssetInUse(db, asset))) {
            await db.mediaAsset.delete({ where: { id: asset.id } });
            discarded.push(asset.objectKey);
          }
        }
        return { banner, discarded };
      });
    };

    let result: Awaited<ReturnType<typeof persist>>;
    try {
      result = await persist();
    } catch (error) {
      await Promise.all(
        uploaded.map(({ objectKey }) => this.media.discard(objectKey)),
      );
      throw error;
    }
    // After commit, a cleanup failure must never roll back uploads now in use.
    await Promise.all(result.discarded.map((key) => this.media.discard(key)));
    return toBannerResponse(result.banner);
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
    scheduledAt?: string,
    db?: Prisma.TransactionClient,
  ): Promise<ReturnType<typeof toArticleResponse>> {
    if (!db) {
      return this.prisma.$transaction(async (transaction) => {
        await lockArticleMediaReferences(transaction, 'write-reference');
        return this.createArticle(authorId, input, scheduledAt, transaction);
      });
    }
    const prepared = await this.prepareArticleFields(authorId, input, db);
    const publishedAt =
      scheduledAt === undefined ? undefined : new Date(scheduledAt);
    if (publishedAt && !(publishedAt.getTime() > Date.now())) {
      throw fieldValidationException({ scheduledAt: ['MUST_BE_FUTURE'] });
    }
    try {
      const article = await db.article.create({
        data: {
          ...prepared.fields,
          ...(publishedAt ? { publishedAt } : {}),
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
    input: UpdateArticleDto,
    db?: Prisma.TransactionClient,
    expectedRevision?: number,
  ): Promise<ReturnType<typeof toArticleResponse>> {
    if (!db) {
      return this.prisma.$transaction(async (transaction) => {
        await lockArticleMediaReferences(transaction, 'write-reference');
        return this.updateArticle(
          authorId,
          articleId,
          input,
          transaction,
          expectedRevision,
        );
      });
    }
    const existing = await db.article.findFirst({
      where: { id: articleId, authorId },
    });
    if (!existing) throw new NotFoundException('Article not found');
    const publishedAt =
      input.scheduledAt === undefined ? undefined : new Date(input.scheduledAt);
    if (publishedAt)
      assertCanReschedule(existing.publishedAt, publishedAt, new Date());
    if (
      expectedRevision !== undefined &&
      existing.revision !== expectedRevision
    )
      throw articleRevisionConflict();
    if (input.slug !== existing.slug) {
      throw new ConflictException({
        code: 'ARTICLE_SLUG_IMMUTABLE',
        message: 'A published article slug cannot be changed',
      });
    }
    const prepared = await this.prepareArticleFields(authorId, input, db);
    const contentChanged =
      (
        [
          'title',
          'metaDescription',
          'seoTitle',
          'seoDescription',
          'seoKeywords',
          'coverMediaId',
          'coverImageAlt',
          'bodyHtml',
          'keyPoints',
        ] as const
      ).some(
        (field) => !isDeepStrictEqual(existing[field], prepared.fields[field]),
      ) ||
      (input.faq !== undefined &&
        !isDeepStrictEqual(
          existing.faq,
          input.faq === null ? null : prepared.fields.faq,
        ));
    if (publishedAt) {
      // Wait for a concurrent write before checking the publication deadline.
      const [locked] = await db.$queryRaw<
        { publishedAt: Date; revision: number }[]
      >`
        SELECT "publishedAt", revision FROM "Article"
        WHERE id = ${articleId}::uuid AND "authorId" = ${authorId}::uuid FOR UPDATE`;
      if (!locked) throw articleRevisionConflict();
      assertCanReschedule(locked.publishedAt, publishedAt, new Date());
      if (locked.revision !== existing.revision)
        throw articleRevisionConflict();
    }
    try {
      const article = await db.article.update({
        where: { id: articleId, authorId, revision: existing.revision },
        data: {
          ...prepared.fields,
          ...(publishedAt ? { publishedAt } : {}),
          // Non-content writes still advance revision for draft conflict checks.
          ...(contentChanged ? {} : { updatedAt: existing.updatedAt }),
          revision: { increment: 1 },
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
        error.code === 'P2025'
      ) {
        throw articleRevisionConflict();
      }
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
    try {
      await this.prisma.article.delete({ where: { id: articleId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        // The restrictive glossary FK also protects against concurrent inserts.
        if (error.code === 'P2003') {
          throw new ConflictException({
            code: 'ARTICLE_USED_BY_GLOSSARY',
            message:
              'Move or delete glossary entries referencing this article before deleting it',
          });
        }
        if (error.code === 'P2025')
          throw new NotFoundException('Article not found');
      }
      throw error;
    }
  }

  private async findOwnedArticleOrThrow(authorId: string, articleId: string) {
    const article = await this.prisma.article.findFirst({
      where: { id: articleId, authorId },
      select: { id: true },
    });
    if (!article) throw new NotFoundException('Article not found');
    return article;
  }

  private async prepareArticleFields(
    authorId: string,
    input: CreateArticleDto,
    db: Prisma.TransactionClient,
  ) {
    const title = input.title.trim();
    const metaDescription = input.metaDescription.trim();
    const coverImageAlt = input.coverImageAlt.trim();
    for (const [field, value] of Object.entries({
      title,
      metaDescription,
      coverImageAlt,
    })) {
      if (!value) throw fieldValidationException({ [field]: ['REQUIRED'] });
    }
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
      db.user.findUnique({
        where: { id: authorId },
        include: { authorProfile: true },
      }),
      db.mediaAsset.findFirst({
        where: {
          id: input.coverMediaId,
          uploadedById: authorId,
          kind: MediaKind.ARTICLE_COVER,
        },
      }),
      db.articleCategory.findUnique({
        where: { id: input.categoryId },
      }),
      db.articleTag.findMany({
        where: { id: { in: input.tagIds } },
      }),
      input.bannerId
        ? db.articleBanner.findUnique({
            where: { id: input.bannerId },
          })
        : db.articleBanner.findFirst({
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

    const bodyHtml = await this.body.sanitize(authorId, input.bodyHtml, db);
    const faq =
      input.faq === undefined
        ? undefined
        : input.faq === null
          ? Prisma.DbNull
          : sanitizeArticleFaq(input.faq);
    return {
      tagIds: tags.map((tag) => tag.id),
      fields: {
        slug: input.slug,
        title,
        metaDescription,
        seoTitle: seoTitle ?? null,
        seoDescription: seoDescription ?? null,
        seoKeywords: seoKeywords ?? [],
        coverMediaId: cover.id,
        coverImageAlt,
        bodyHtml,
        ...(faq === undefined ? {} : { faq }),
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

function assertCanReschedule(current: Date, next: Date, now: Date) {
  if (current <= now) {
    throw new ConflictException({
      code: 'ARTICLE_ALREADY_PUBLISHED',
      message:
        'The article has already been published; its publication time cannot be changed',
    });
  }
  if (!(next > now))
    throw fieldValidationException({ scheduledAt: ['MUST_BE_FUTURE'] });
}
export function articleRevisionConflict() {
  return new ConflictException({
    code: 'ARTICLE_REVISION_CONFLICT',
    message:
      'The published article has changed; create a new revision draft before publishing',
  });
}
