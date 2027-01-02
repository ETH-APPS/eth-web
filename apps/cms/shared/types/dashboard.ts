import type { ArticleMedia, ArticleTaxonomy } from './article'

export interface DashboardArticle {
  id: string
  kind: 'ARTICLE' | 'DRAFT'
  status: 'PUBLISHED' | 'SCHEDULED' | 'DRAFT'
  title: string | null
  slug: string | null
  metaDescription: string | null
  cover: ArticleMedia | null
  coverImageAlt: string
  category: ArticleTaxonomy | null
  author: { id: string, name: string }
  publishedAt: string | null
  updatedAt: string
  hasRevisionDraft: boolean
  canEdit: boolean
  canDelete: boolean
  publicPath: string | null
}

export interface DashboardChange {
  id: string
  resourceId: string
  resourceType: 'ARTICLE' | 'DRAFT' | 'BANNER' | 'CATEGORY' | 'TAG'
  changeType: 'CREATED' | 'UPDATED' | 'PUBLISHED' | 'SAVED'
  title: string | null
  occurredAt: string
  canEdit: boolean
}

export interface DashboardPage<T> {
  items: T[]
  pagination: { page: number, limit: number, total: number, totalPages: number }
}

export type DashboardChanges = DashboardPage<DashboardChange> & { mode: 'LATEST_STATE' }

interface DashboardPreview<T> { items: T[], total: number, remaining: number }

export interface DashboardSummary {
  asOf: string
  scope: 'ALL_AUTHORS'
  totals: Record<'articles' | 'banners' | 'categories' | 'tags', number>
  articleStatuses: Record<'published' | 'scheduled' | 'drafts' | 'revisionDrafts', number>
  recentArticles: DashboardPage<DashboardArticle>
  categories: DashboardPreview<ArticleTaxonomy & { articleCount: number }>
  tags: DashboardPreview<ArticleTaxonomy>
  recentChanges: DashboardChanges
}