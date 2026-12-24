import type { ArticleMedia } from './article'

export interface ArticleSidebarCta {
  key: 'ARTICLE_SIDEBAR_CTA'
  version: number
  image: ArticleMedia | null
  imageAlt: string | null
  linkUrl: string | null
  openInNewTab: boolean
  updatedAt: string
  updatedById: string | null
}

export interface SaveArticleSidebarCta {
  version: number
  image?: File
  imageAlt: string
  linkUrl: string
  openInNewTab: boolean
}