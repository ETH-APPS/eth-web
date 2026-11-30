import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { ArticleHomepage, ArticleList, PublishedArticle } from '#shared/types/article'

export async function getArticleHomepage(api: AxiosInstance, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<ArticleHomepage>>('/article-homepage', { signal })
  return response.data.data
}

export async function getArticle(api: AxiosInstance, slug: string, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<PublishedArticle>>(`/articles/${encodeURIComponent(slug)}`, { signal })
  return response.data.data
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
