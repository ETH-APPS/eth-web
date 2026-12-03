import type { ArticleFaq } from '#shared/types/article'

export interface ArticleBodyImageDraft {
  id: string
  file?: File
  mediaId?: string
  previewUrl: string
  alt: string
}

export interface ArticleDraft {
  faq?: ArticleFaq | null
  articleId?: string
  title: string
  slug: string
  metaDescription: string
  seoTitle?: string
  seoDescription?: string
  seoKeywords?: string[]
  coverFile?: File
  existingCoverMediaId?: string
  coverImageAlt: string
  bodyHtml: string
  bodyImages: ArticleBodyImageDraft[]
  keyPoints: string[]
  categoryId: string
  tagIds: string[]
  bannerId?: string
  authorId: string
}
