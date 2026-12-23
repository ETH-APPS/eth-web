import type { ApiEnvelope } from '../../../shared/types/api'
import { articleBackend, articleUpstreamError } from '../../utils/articleApi'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const slug = getRouterParam(event, 'slug') ?? ''
  try {
    const response = await articleBackend(event).get<ApiEnvelope<{ slug: string }>>(`/authors/${encodeURIComponent(slug)}`)
    return response.data
  }
  catch (error) {
    articleUpstreamError(error)
  }
})
