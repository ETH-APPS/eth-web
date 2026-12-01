import { createError, getRouterParam, setHeader, setResponseStatus } from 'h3'
import { assertSameOrigin, backendApi, upstreamError } from '../../../utils/api'
import { cmsAccessToken } from '../../../utils/auth'

const resources = ['categories', 'tags'] as const
type Resource = typeof resources[number]

function isResource(value: string): value is Resource {
  return resources.includes(value as Resource)
}

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  setHeader(event, 'cache-control', 'no-store')
  const resource = getRouterParam(event, 'resource') ?? ''
  if (!isResource(resource))
    throw createError({ status: 404, statusText: 'CMS resource not found' })
  const id = getRouterParam(event, 'id') ?? ''

  const token = await cmsAccessToken(event)
  try {
    const response = await backendApi(event).delete(
      `/cms/${resource}/${encodeURIComponent(id)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    setResponseStatus(event, response.status)
    return null
  } catch (error) {
    upstreamError(error)
  }
})
