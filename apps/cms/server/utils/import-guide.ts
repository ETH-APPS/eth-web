import { createError, getHeader, setHeader, type H3Event } from 'h3'
import type { ApiEnvelope } from '../../shared/types/api'
import type { CmsGuide, GuideAuthorOption } from '../../shared/types/import-guide'
import { assertSameOrigin, backendApi, upstreamError } from './api'
import { cmsAccessToken } from './auth'
import { readCmsArticleJson } from './cms'

export async function forwardImportGuide(event: H3Event, action?: 'save' | 'authors') {
  setHeader(event, 'cache-control', 'no-store')
  const writes = action === 'save'
  if (writes) {
    assertSameOrigin(event)
    if (getHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
      throw createError({ status: 415, statusText: 'JSON required' })
  }
  const token = await cmsAccessToken(event)
  const body = writes ? await readCmsArticleJson<unknown>(event) : undefined
  try {
    const response = await backendApi(event).request<ApiEnvelope<CmsGuide | GuideAuthorOption[]>>({
      url: `/cms/pages/import-china-guide${action === 'authors' ? '/authors' : ''}`,
      method: writes ? 'PUT' : 'GET',
      data: body,
      headers: { Authorization: `Bearer ${token}`, ...(writes ? { 'Content-Type': 'application/json' } : {}) },
      maxRedirects: 0,
    })
    return response.data
  } catch (error) {
    upstreamError(error)
  }
}