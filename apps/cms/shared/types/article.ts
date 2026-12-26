export interface ArticleTaxonomy {
  id: string
  name: string
  slug: string
}

export interface ArticleMedia {
  id: string
  kind: string
  url: string
  mimeType: string
  sizeBytes: number
  width: number
  height: number
}

export type ArticleAssetKind = 'ARTICLE_COVER' | 'ARTICLE_BODY'
export type CmsMediaKind = ArticleAssetKind | 'BANNER_ILLUSTRATION'

export interface CmsMediaItem extends ArticleMedia {
  kind: CmsMediaKind
  createdAt: string
  displayName: string | null
  archivedAt: string | null
}

export type MediaGalleryStatus = 'ACTIVE' | 'ARCHIVED'

export type UpdateArticleMedia = { displayName: string } | { archived: boolean }

export interface CmsMediaList {
  items: CmsMediaItem[]
  pagination: ArticleList['pagination']
}

export interface ArticleBanner {
  id: string
  title: string
  description: string
  isDefault: boolean
  image: ArticleMedia
  mobileImage: ArticleMedia | null
  mobileImageAlt: string | null
  linkUrl: string | null
}

export interface ArticleAuthor {
  id: string
  name: string
  slug: string
  jobTitle: string
  bio: string
  linkedinUrl: string
}

export interface ArticleCardAuthor {
  id: string
  name: string
  slug: string
}

export interface ArticleCard {
  id: string
  slug: string
  title: string
  metaDescription: string
  publishedAt: string
  updatedAt: string
  cover: ArticleMedia
  coverImageAlt: string
  category: ArticleTaxonomy
  tags: ArticleTaxonomy[]
  author: ArticleCardAuthor
}

export interface ArticleList {
  items: ArticleCard[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface ArticleFaq {
  subtitle: string
  description?: string
  items: { question: string; answerHtml: string }[]
}

export interface DraftArticleFaq {
  subtitle?: string
  description?: string
  items?: Partial<ArticleFaq['items'][number]>[]
}

export interface CreatedArticle {
  faq: ArticleFaq | null
  id: string
  slug: string
  title: string
  metaDescription: string
  seoTitle: string | null
  seoDescription: string | null
  seoKeywords: string[]
  publishedAt: string
  cover: ArticleMedia
  coverImageAlt: string
  keyPoints: string[]
  category: ArticleTaxonomy
  tags: ArticleTaxonomy[]
  banner: ArticleBanner
  author: ArticleAuthor
}

export interface PublishedArticle extends CreatedArticle {
  bodyHtml: string
  updatedAt: string
}

export interface CmsArticleDetail extends PublishedArticle {
  status: 'PUBLISHED' | 'SCHEDULED'
}

export interface CreateArticlePayload {
  faq?: ArticleFaq | null
  title: string
  slug: string
  metaDescription: string
  seoTitle?: string
  seoDescription?: string
  seoKeywords?: string[]
  coverMediaId: string
  coverImageAlt: string
  bodyHtml: string
  keyPoints: string[]
  categoryId: string
  tagIds: string[]
  bannerId?: string
}

export type PublishNewArticlePayload = CreateArticlePayload & { scheduledAt?: string }
export type UpdateArticlePayload = CreateArticlePayload & { scheduledAt?: string }
export type PublishArticleDraftPayload = { version: number; scheduledAt?: string }

export interface SaveArticleDraftPayload {
  faq?: DraftArticleFaq | null
  title: string | null
  slug: string | null
  metaDescription: string | null
  seoTitle: string | null
  seoDescription: string | null
  seoKeywords: string[] | null
  coverMediaId: string | null
  coverImageAlt: string | null
  bodyHtml: string | null
  keyPoints: string[] | null
  categoryId: string | null
  tagIds: string[] | null
  bannerId: string | null
}

export interface ArticleDraft {
  id: string
  articleId: string | null
  title: string | null
  payload?: (Partial<SaveArticleDraftPayload> & {
    cover?: ArticleMedia | null
    category?: ArticleTaxonomy | null
    tags?: ArticleTaxonomy[]
    banner?: ArticleBanner | null
    author?: ArticleCardAuthor
  }) | null
  version: number
  createdAt: string
  updatedAt: string
}
