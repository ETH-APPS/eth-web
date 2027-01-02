import type {
  ArticleCategory,
  ArticleDraft,
  ArticleTag,
  MediaAsset,
  Prisma,
} from '../generated/prisma/client.js';
import { readArticleFaq } from './article-faq.js';

export const bannerInclude = {
  image: true,
  mobileImage: true,
} satisfies Prisma.ArticleBannerInclude;

type BannerWithImages = Prisma.ArticleBannerGetPayload<{
  include: typeof bannerInclude;
}>;

export const articleInclude = {
  coverMedia: true,
  category: true,
  banner: { include: bannerInclude },
  author: { include: { authorProfile: true } },
  tags: { include: { tag: true } },
} satisfies Prisma.ArticleInclude;

type ArticleWithRelations = Prisma.ArticleGetPayload<{
  include: typeof articleInclude;
}>;

export const articleCardSelect = {
  id: true,
  slug: true,
  title: true,
  metaDescription: true,
  publishedAt: true,
  updatedAt: true,
  coverMedia: true,
  coverImageAlt: true,
  category: true,
  tags: { include: { tag: true } },
  author: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      authorProfile: { select: { slug: true } },
    },
  },
} satisfies Prisma.ArticleSelect;

type ArticleCard = Prisma.ArticleGetPayload<{
  select: typeof articleCardSelect;
}>;

export function toArticleCardResponse(article: ArticleCard) {
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    metaDescription: article.metaDescription,
    publishedAt: article.publishedAt,
    updatedAt: article.updatedAt,
    cover: toMediaResponse(article.coverMedia),
    coverImageAlt: article.coverImageAlt,
    category: toTaxonomyResponse(article.category),
    tags: article.tags
      .map(({ tag }) => toTaxonomyResponse(tag))
      .sort((first, second) => first.name.localeCompare(second.name, 'id-ID')),
    author: {
      id: article.author.id,
      name: [article.author.firstName, article.author.lastName]
        .filter(Boolean)
        .join(' '),
      slug: article.author.authorProfile!.slug,
    },
  };
}

export function toMediaResponse(media: MediaAsset) {
  return {
    id: media.id,
    kind: media.kind,
    url: media.publicUrl,
    mimeType: media.mimeType,
    sizeBytes: media.sizeBytes,
    width: media.width,
    height: media.height,
  };
}

export function toTaxonomyResponse(
  value: Pick<ArticleCategory, 'id' | 'name' | 'slug'>,
) {
  return { id: value.id, name: value.name, slug: value.slug };
}

export function toBannerResponse(value: BannerWithImages) {
  return {
    id: value.id,
    title: value.title,
    description: value.description,
    isDefault: value.isDefault,
    image: toMediaResponse(value.image),
    mobileImage: value.mobileImage ? toMediaResponse(value.mobileImage) : null,
    mobileImageAlt: value.mobileImageAlt,
    linkUrl: value.linkUrl,
  };
}

export function toArticleResponse(article: ArticleWithRelations) {
  const profile = article.author.authorProfile!;
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    metaDescription: article.metaDescription,
    seoTitle: article.seoTitle,
    seoDescription: article.seoDescription,
    seoKeywords: article.seoKeywords,
    publishedAt: article.publishedAt,
    cover: toMediaResponse(article.coverMedia),
    coverImageAlt: article.coverImageAlt,
    keyPoints: article.keyPoints,
    faq: readArticleFaq(article.faq),
    category: toTaxonomyResponse(article.category),
    tags: article.tags
      .map(({ tag }) => toTaxonomyResponse(tag))
      .sort((first, second) => first.name.localeCompare(second.name, 'id-ID')),
    banner: toBannerResponse(article.banner),
    author: {
      id: article.author.id,
      name: [article.author.firstName, article.author.lastName]
        .filter(Boolean)
        .join(' '),
      slug: profile.slug,
      avatarUrl: article.author.avatarUrl,
      jobTitle: profile.jobTitle,
      bio: profile.bio,
      linkedinUrl: profile.linkedinUrl,
    },
  };
}

export function draftPayloadObject(
  payload: Prisma.JsonValue,
): Record<string, unknown> {
  return payload && typeof payload === 'object' && !Array.isArray(payload)
    ? { ...payload }
    : {};
}

export function toDraftResponse(draft: ArticleDraft) {
  return {
    id: draft.id,
    authorId: draft.authorId,
    articleId: draft.articleId,
    title: draft.title,
    payload: draftPayloadObject(draft.payload),
    version: draft.version,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

export type CmsDraftCard = Pick<
  ArticleDraft,
  | 'id'
  | 'authorId'
  | 'articleId'
  | 'title'
  | 'payload'
  | 'version'
  | 'createdAt'
  | 'updatedAt'
>;

type DraftCardReferences = {
  media: Map<string, MediaAsset>;
  categories: Map<string, ArticleCategory>;
  tags: Map<string, ArticleTag>;
  banners: Map<string, BannerWithImages>;
  author: {
    id: string;
    firstName: string;
    lastName: string | null;
    authorProfile: { slug: string } | null;
  };
};

export function toCmsDraftCardResponse(
  draft: CmsDraftCard,
  references: DraftCardReferences,
) {
  const payload = draftPayloadObject(draft.payload);
  const cover =
    typeof payload.coverMediaId === 'string'
      ? references.media.get(payload.coverMediaId)
      : undefined;
  const category =
    typeof payload.categoryId === 'string'
      ? references.categories.get(payload.categoryId)
      : undefined;
  const banner =
    typeof payload.bannerId === 'string'
      ? references.banners.get(payload.bannerId)
      : undefined;
  const tagIds = Array.isArray(payload.tagIds)
    ? payload.tagIds.filter((id): id is string => typeof id === 'string')
    : [];
  return {
    id: draft.id,
    authorId: draft.authorId,
    articleId: draft.articleId,
    title: draft.title,
    slug: typeof payload.slug === 'string' ? payload.slug : '',
    updatedAt: draft.updatedAt,
    publishedAt: null,
    cover: cover ? toMediaResponse(cover) : null,
    coverImageAlt:
      typeof payload.coverImageAlt === 'string' ? payload.coverImageAlt : '',
    category: category ? toTaxonomyResponse(category) : null,
    tags: tagIds
      .flatMap((id) => {
        const tag = references.tags.get(id);
        return tag ? [toTaxonomyResponse(tag)] : [];
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
    banner: banner ? toBannerResponse(banner) : null,
    author: {
      id: references.author.id,
      name: [references.author.firstName, references.author.lastName]
        .filter(Boolean)
        .join(' '),
      slug: references.author.authorProfile?.slug ?? '',
    },
    version: draft.version,
    createdAt: draft.createdAt,
    status: 'DRAFT' as const,
  };
}
