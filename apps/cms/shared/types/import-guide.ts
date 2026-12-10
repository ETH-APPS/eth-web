export interface GuideFaq {
  title: string
  subtitle: string
  description?: string
  items: { question: string, answerHtml: string }[]
}

export interface GuideContent {
  eyebrow: string
  title: string
  intro: string
  keyPoints: string[]
  bodyHtml: string
  tagIds: string[]
  faq: GuideFaq | null
  seoTitle: string
  seoDescription: string
  seoKeywords: string[]
  authorId: string | null
}

export interface GuideAuthorOption {
  id: string
  name: string
  slug: string
}

export interface CmsGuide {
  key: 'IMPORT_CHINA_GUIDE'
  version: number
  draft: GuideContent | null
  published: (GuideContent & { publishedAt: string, updatedAt: string, revision: number }) | null
}