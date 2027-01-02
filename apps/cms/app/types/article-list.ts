import type { ArticleMedia, ArticleTaxonomy } from '#shared/types/article'

// Presentation fields shared by the management and dashboard endpoints.
export interface CmsArticleListItem {
  id: string
  kind?: 'ARTICLE' | 'DRAFT'
  status: 'PUBLISHED' | 'SCHEDULED' | 'DRAFT'
  title: string | null
  slug: string | null
  metaDescription?: string | null
  cover: ArticleMedia | null
  coverImageAlt: string
  category: ArticleTaxonomy | null
  author: { name: string }
  publishedAt: string | null
  updatedAt: string
  articleId?: string | null
  hasRevisionDraft?: boolean
  canEdit?: boolean
  canDelete?: boolean
}