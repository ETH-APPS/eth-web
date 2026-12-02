import { getRouterParam, setHeader, setResponseStatus } from 'h3'
import { assertSameOrigin, backendApi, upstreamError } from '../../../utils/api'
import { cmsAccessToken } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  setHeader(event, 'cache-control', 'no-store')
  const id = getRouterParam(event, 'id') ?? ''
  const token = await cmsAccessToken(event)
  try {
    const response = await backendApi(event).delete(`/cms/article-drafts/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    setResponseStatus(event, response.status)
    return null
  } catch (error) {
    upstreamError(error)
  }
})