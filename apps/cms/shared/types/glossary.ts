import type { ArticleList } from './article'

export interface GlossaryArticle {
  id: string
  slug: string
  title: string
}

export interface GlossaryEntry {
  id: string
  keyword: string
  letter: string
  article: GlossaryArticle | null
}

export interface GlossaryList {
  items: GlossaryEntry[]
  pagination: ArticleList['pagination']
}

export interface GlossaryListParams {
  page: number
  limit: number
  q?: string
}

export interface SaveGlossaryEntry {
  keyword: string
  articleId: string | null
}