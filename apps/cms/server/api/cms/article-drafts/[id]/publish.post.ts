import { getRouterParam, setHeader, setResponseStatus } from 'h3'
import type { ApiEnvelope } from '../../../../../shared/types/api'
import type { CreatedArticle, PublishArticleDraftPayload } from '../../../../../shared/types/article'
import { assertSameOrigin, backendApi, upstreamError } from '../../../../utils/api'
import { cmsAccessToken } from '../../../../utils/auth'

import { readCmsArticleJson } from '../../../../utils/cms'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  setHeader(event, 'cache-control', 'no-store')
  const id = getRouterParam(event, 'id') ?? ''
  const input = await readCmsArticleJson<PublishArticleDraftPayload>(event)
  const token = await cmsAccessToken(event)
  try {
    const response = await backendApi(event).post<ApiEnvelope<CreatedArticle>>(`/cms/article-drafts/${encodeURIComponent(id)}/publish`, input, {
      headers: { Authorization: `Bearer ${token}` },
    })
    setResponseStatus(event, response.status)
    return response.data
  } catch (error) {
    upstreamError(error)
  }
})