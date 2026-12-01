import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import sanitizeHtml from 'sanitize-html';
import { MediaKind, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { fieldValidationException } from '../http/validation-exception.js';
import { ArticleMediaService } from './article-media.service.js';
import {
  articleInclude,
  articleCardSelect,
  toArticleCardResponse,
  toArticleResponse,
  toBannerResponse,
  toTaxonomyResponse,
} from './article-response.mapper.js';
import type { CreateArticleDto } from './dto/create-article.dto.js';
import type { CreateBannerDto } from './dto/create-banner.dto.js';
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

  async createArticle(authorId: string, input: CreateArticleDto) {
    const prepared = await this.prepareArticleFields(authorId, input);
    try {
      const article = await this.prisma.article.create({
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
  ) {
    const prepared = await this.prepareArticleFields(authorId, input);
    await this.findOwnedArticleOrThrow(authorId, articleId);
    try {
      const article = await this.prisma.article.update({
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
