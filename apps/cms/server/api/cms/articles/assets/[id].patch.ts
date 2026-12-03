import { getRouterParam, readBody, setHeader } from 'h3'
import type { ApiEnvelope } from '../../../../../shared/types/api'
import type { CmsMediaItem } from '../../../../../shared/types/article'
import { assertSameOrigin, backendApi, upstreamError } from '../../../../utils/api'
import { cmsAccessToken } from '../../../../utils/auth'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  setHeader(event, 'cache-control', 'no-store')
  const token = await cmsAccessToken(event)
  const id = getRouterParam(event, 'id') ?? ''
  const input = await readBody<unknown>(event)
  try {
    const response = await backendApi(event).patch<ApiEnvelope<CmsMediaItem>>(`/cms/articles/assets/${encodeURIComponent(id)}`, input, {
      headers: { Authorization: `Bearer ${token}` },
    })
    return response.data
  } catch (error) {
    upstreamError(error)
  }
})