import type { ArticleMedia } from './article'

export interface ArticleSidebarCta {
  key: 'ARTICLE_SIDEBAR_CTA'
  image: ArticleMedia
  imageAlt: string
  linkUrl: string | null
  openInNewTab: boolean
  updatedAt: string
}