import { getRouterParam, setHeader, setResponseStatus } from 'h3'
import { assertSameOrigin, backendApi, upstreamError } from '../../../../utils/api'
import { cmsAccessToken } from '../../../../utils/auth'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  setHeader(event, 'cache-control', 'no-store')
  const token = await cmsAccessToken(event)
  const id = getRouterParam(event, 'id') ?? ''
  try {
    const response = await backendApi(event).delete(`/cms/articles/assets/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    setResponseStatus(event, response.status)
    return null
  } catch (error) {
    upstreamError(error)
  }
})