export interface ImportGuideAuthor {
  id: string
  name: string
  slug: string
  avatarUrl?: string | null
  jobTitle: string
  bio: string
  linkedinUrl: string
}

export interface PublishedImportGuide {
  key: 'IMPORT_CHINA_GUIDE'
  eyebrow: string
  title: string
  intro: string
  keyPoints: string[]
  bodyHtml: string
  tags: { id: string, name: string, slug: string }[]
  faq: { title: string, subtitle: string, description?: string, items: { question: string, answerHtml: string }[] } | null
  seoTitle: string
  seoDescription: string
  seoKeywords: string[]
  author: ImportGuideAuthor | null
  publishedAt: string
  updatedAt: string
  revision: number
}