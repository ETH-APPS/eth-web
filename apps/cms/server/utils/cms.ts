import { createError, getHeader, getRequestWebStream, readBody, readRawBody, setResponseStatus, type H3Event } from 'h3'
import type { ApiEnvelope } from '../../shared/types/api'
import { articleJsonLimit } from '../../shared/utils/article-json'
import { assertSameOrigin, backendApi, upstreamError } from './api'
import { cmsAccessToken } from './auth'

const MAX_MULTIPART_BYTES = 6 * 1024 * 1024
export const bannerMultipartLimit = { maxBytes: 11 * 1024 * 1024, statusText: 'Banner multipart exceeds 11 MiB' }

export async function readCmsArticleJson<T>(event: H3Event) {
  const tooLarge = () => createError({ status: 413, statusText: 'Article JSON exceeds 4 MiB' })
  if (Number(getHeader(event, 'content-length')) > articleJsonLimit) throw tooLarge()
  const raw = await readRawBody(event, false)
  if (raw && raw.byteLength > articleJsonLimit) throw tooLarge()
  return readBody<T>(event)
}

export async function forwardCmsMultipart<T>(event: H3Event, path: string, method: 'post' | 'put' | 'patch' = 'post',
  { maxBytes, statusText } = { maxBytes: MAX_MULTIPART_BYTES, statusText: 'Upload too large' },
) {
  assertSameOrigin(event)
  const contentType = getHeader(event, 'content-type') ?? ''
  if (!contentType.startsWith('multipart/form-data;'))
    throw createError({ status: 415, statusText: 'Multipart form data required' })

  const contentLength = Number(getHeader(event, 'content-length') ?? 0)
  const tooLarge = () => createError({ status: 413, statusText })
  if (contentLength > maxBytes) throw tooLarge()

  const token = await cmsAccessToken(event)
  const reader = getRequestWebStream(event)?.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > maxBytes) {
          void reader.cancel().catch(() => {})
          throw tooLarge()
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
  }
  const body = Buffer.concat(chunks)
  if (!body.length)
    throw createError({ status: 400, statusText: 'Upload body required' })

  try {
    const response = await backendApi(event)[method]<ApiEnvelope<T>>(path, body, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': contentType,
        'Content-Length': body.length,
      },
      maxBodyLength: maxBytes,
      maxRedirects: 0,
    })
    setResponseStatus(event, response.status)
    return response.data
  } catch (error) {
    upstreamError(error)
  }
}
