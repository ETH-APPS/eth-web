import axios from 'axios'
import { createError, getQuery, getRouterParam, readBody, setHeader, setResponseStatus, type H3Event } from 'h3'
import type { ApiEnvelope } from '../../shared/types/api'
import type { GlossaryEntry, GlossaryList, SaveGlossaryEntry } from '../../shared/types/glossary'
import { assertSameOrigin, backendApi, upstreamError } from './api'
import { cmsAccessToken } from './auth'

export async function forwardCmsGlossary(event: H3Event, method: 'GET' | 'POST' | 'PUT' | 'DELETE') {
  setHeader(event, 'cache-control', 'no-store')
  if (method !== 'GET') assertSameOrigin(event)
  const token = await cmsAccessToken(event)
  let path = '/cms/glossary'
  if (method === 'PUT' || method === 'DELETE') {
    const id = getRouterParam(event, 'id', { decode: true }) ?? ''
    if (!id || id === '.' || id === '..') throw createError({ status: 400, statusText: 'Invalid entry ID' })
    path += `/${encodeURIComponent(id)}`
  }
  const data = method === 'POST' || method === 'PUT' ? await readBody<SaveGlossaryEntry>(event) : undefined

  try {
    const response = await backendApi(event).request<ApiEnvelope<GlossaryList | GlossaryEntry>>({
      method,
      url: path,
      params: method === 'GET' ? getQuery(event) : undefined,
      data,
      headers: { Authorization: `Bearer ${token}` },
      maxRedirects: 0,
    })
    setResponseStatus(event, response.status)
    return method === 'DELETE' ? null : response.data
  } catch (error) {
    // Nitro replaces Cache-Control with no-cache for thrown 404s. Keep the
    // existing nested error envelope without letting it override no-store.
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      setResponseStatus(event, 404)
      return { statusCode: 404, statusMessage: 'API request failed', data: error.response.data }
    }
    upstreamError(error)
  }
}