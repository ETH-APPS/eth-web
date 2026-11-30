import type { ApiEnvelope } from '../../../shared/types/api'
import type { PublishedArticle } from '../../../shared/types/article'
import { articleBackend, articleUpstreamError } from '../../utils/articleApi'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const slug = getRouterParam(event, 'slug')
  if (!slug)
    throw createError({ statusCode: 400, statusMessage: 'Article slug required' })
  try {
    const response = await articleBackend(event).get<ApiEnvelope<PublishedArticle>>(`/articles/${encodeURIComponent(slug)}`)
    return response.data
  }
  catch (error) {
    articleUpstreamError(error)
  }
})
