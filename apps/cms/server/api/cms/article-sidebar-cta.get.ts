import { setHeader, setResponseStatus } from 'h3'
import type { ApiEnvelope } from '../../../shared/types/api'
import type { ArticleSidebarCta } from '../../../shared/types/article-sidebar-cta'
import { backendApi, upstreamError } from '../../utils/api'
import { cmsAccessToken } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const token = await cmsAccessToken(event)
  try {
    const response = await backendApi(event).get<ApiEnvelope<ArticleSidebarCta>>('/cms/article-sidebar-cta', {
      headers: { Authorization: `Bearer ${token}` },
      maxRedirects: 0,
    })
    setResponseStatus(event, response.status)
    return response.data
  } catch (error) {
    upstreamError(error)
  }
})