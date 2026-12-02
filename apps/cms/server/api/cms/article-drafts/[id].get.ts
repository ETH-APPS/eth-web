import { getRouterParam } from 'h3'
import type { ApiEnvelope } from '../../../../shared/types/api'
import type { ArticleDraft } from '../../../../shared/types/article'
import { backendApi, upstreamError } from '../../../utils/api'
import { cmsAccessToken } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const id = getRouterParam(event, 'id') ?? ''
  const token = await cmsAccessToken(event)
  try {
    const response = await backendApi(event).get<ApiEnvelope<ArticleDraft>>(`/cms/article-drafts/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    return response.data
  } catch (error) {
    upstreamError(error)
  }
})