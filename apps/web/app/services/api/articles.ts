import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { ArticleFaq, ArticleHomepage, ArticleList, PublishedArticle } from '#shared/types/article'

export async function getArticleHomepage(api: AxiosInstance, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<ArticleHomepage>>('/article-homepage', { signal })
  return response.data.data
}

export async function getArticle(api: AxiosInstance, slug: string, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<Omit<PublishedArticle, 'faq'> & { faq?: unknown }>>(`/articles/${encodeURIComponent(slug)}`, { signal })
  const article = response.data.data
  return { ...article, faq: isArticleFaq(article.faq) ? article.faq : null }
}

// Allow older API responses without FAQ; shape checking is not HTML sanitization.
function isArticleFaq(value: unknown): value is ArticleFaq {
  const isRecord = (entry: unknown): entry is Record<string, unknown> =>
    typeof entry === 'object' && entry !== null && !Array.isArray(entry)
  const isText = (entry: unknown): entry is string => typeof entry === 'string' && entry.trim() !== ''

  return isRecord(value) && isText(value.subtitle)
    && (value.description === undefined || typeof value.description === 'string')
    && Array.isArray(value.items) && value.items.length > 0
    && value.items.every((item: unknown) => isRecord(item) && isText(item.question) && isText(item.answerHtml))
}

export async function listArticles(api: AxiosInstance, page: number, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<ArticleList>>('/articles', {
    params: { page, limit: 100 },
    signal,
  })
  return response.data.data
}

// Keep the existing multi-tag filters and sorting correct across the entire
// catalogue, not just the first API page. The backend currently sorts by date only.
export async function getArticleCatalog(api: AxiosInstance, signal?: AbortSignal) {
  const first = await listArticles(api, 1, signal)
  const items = [...first.items]
  for (let page = 2; page <= first.pagination.totalPages; page++) {
    const next = await listArticles(api, page, signal)
    items.push(...next.items)
  }
  return [...new Map(items.map(article => [article.id, article])).values()]
}
