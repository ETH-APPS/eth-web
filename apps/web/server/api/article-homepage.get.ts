import type { ApiEnvelope } from '../../shared/types/api'
import type { ArticleHomepage } from '../../shared/types/article'
import { articleBackend, articleUpstreamError } from '../utils/articleApi'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  try {
    const response = await articleBackend(event).get<ApiEnvelope<ArticleHomepage>>('/article-homepage', {
      params: getQuery(event),
    })
    return response.data
  }
  catch (error) {
    articleUpstreamError(error)
  }
})
