import type { H3Event } from 'h3'
import type { ApiEnvelope } from '../../shared/types/api'
import type { ArticleList } from '../../shared/types/article'
import { articleBackend, articleUpstreamError } from './articleApi'

// Match the public article API's maximum page size. Each sitemap fetches one API page.
export const articleSitemapPageSize = 100

export async function getArticleSitemapPage(event: H3Event, page: number) {
  try {
    const response = await articleBackend(event).get<ApiEnvelope<ArticleList>>('/articles', {
      params: { page, limit: articleSitemapPageSize },
    })
    return response.data.data
  }
  catch (error) {
    // Do not turn an unavailable API into a successful but incomplete sitemap.
    articleUpstreamError(error)
  }
}
