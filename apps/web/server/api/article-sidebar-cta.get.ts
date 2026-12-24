import type { ApiEnvelope } from '../../shared/types/api'
import type { ArticleSidebarCta } from '../../shared/types/article-sidebar-cta'
import { articleBackend, articleUpstreamError } from '../utils/articleApi'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  try {
    const response = await articleBackend(event).get<ApiEnvelope<ArticleSidebarCta | null>>('/article-sidebar-cta', { maxRedirects: 0 })
    setResponseStatus(event, response.status)
    return response.data
  }
  catch (error) {
    try {
      articleUpstreamError(error)
    }
    catch (failure) {
      const { statusCode, statusMessage } = failure as ReturnType<typeof createError>
      // Nitro overrides Cache-Control for thrown 404s. Send the normalized
      // upstream failure here so even an unavailable endpoint stays no-store.
      setResponseStatus(event, statusCode, statusMessage)
      return { error: true, statusCode, statusMessage }
    }
  }
})