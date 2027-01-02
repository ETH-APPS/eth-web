import { defineEventHandler, getRequestURL, setHeader } from 'h3'
import type { ApiEnvelope } from '../../shared/types/api'
import { backendApi, upstreamError } from './api'
import { cmsAccessToken } from './auth'

export function dashboardGet<T>(path: '/cms/dashboard' | '/cms/dashboard/articles' | '/cms/dashboard/changes') {
  return defineEventHandler(async (event) => {
    setHeader(event, 'cache-control', 'private, no-store')
    const token = await cmsAccessToken(event)
    try {
      const response = await backendApi(event).get<ApiEnvelope<T>>(path, {
        // Preserve duplicate/unknown parameters for upstream validation.
        params: getRequestURL(event).searchParams,
        maxRedirects: 0,
        headers: { Authorization: `Bearer ${token}` },
      })
      return response.data
    } catch (error) {
      upstreamError(error)
    }
  })
}