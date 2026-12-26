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

export interface ArticleAuthor {
  id: string
  name: string
  slug: string
  avatarUrl?: string | null
  jobTitle: string
  bio: string
  linkedinUrl: string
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
  author: Pick<ArticleAuthor, 'id' | 'name' | 'slug'>
}

export interface ArticleList {
  items: ArticleCard[]
  pagination: { page: number, limit: number, total: number, totalPages: number }
}

export interface ArticleHomepage {
  featured: ArticleCard[]
  popular: ArticleCard[]
  categories: (ArticleList & { category: ArticleTaxonomy })[]
  allArticles: ArticleList
}

export interface ArticleFaq {
  subtitle: string
  description?: string
  items: { question: string, answerHtml: string }[]
}

export interface PublishedArticle extends Omit<ArticleCard, 'author'> {
  seoTitle: string | null
  seoDescription: string | null
  seoKeywords: string[]
  keyPoints: string[]
  bodyHtml: string
  faq: ArticleFaq | null
  author: ArticleAuthor
  banner: {
    id: string
    title: string
    description: string
    isDefault: boolean
    image: ArticleMedia
    mobileImage: ArticleMedia | null
    mobileImageAlt: string | null
    linkUrl: string | null
  }
}

export interface ArticleTocSection {
  id: string
  number: string
  title: string
  children: { id: string, number: string, title: string }[]
}
