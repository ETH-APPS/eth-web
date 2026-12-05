import { createError, getHeader, getRequestWebStream, setHeader, setResponseStatus, type H3Event } from 'h3'
import type { ApiEnvelope } from '../../../shared/types/api'
import type { CmsRmbRateSettings } from '../../../shared/types/rmb-rate'
import { assertSameOrigin, backendApi, upstreamError } from '../../utils/api'
import { cmsAccessToken } from '../../utils/auth'

const MAX_BODY_BYTES = 1024
const tooLarge = () => createError({ status: 413, statusText: 'RMB settings JSON exceeds 1 KiB' })

async function readSettingsJson(event: H3Event) {
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = getRequestWebStream(event)?.getReader()
  // Keep memory bounded even without Content-Length (chunked requests).
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_BODY_BYTES) {
          void reader.cancel().catch(() => {})
          throw tooLarge()
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
  }

  let input: unknown
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw createError({ status: 400, statusText: 'Invalid JSON' })
  }
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw createError({ status: 400, statusText: 'JSON object required' })
  return input
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  assertSameOrigin(event)
  if (getHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    throw createError({ status: 415, statusText: 'JSON required' })
  if (Number(getHeader(event, 'content-length')) > MAX_BODY_BYTES) throw tooLarge()

  const token = await cmsAccessToken(event)
  const input = await readSettingsJson(event)
  try {
    // Forward the complete object so Nest still rejects unknown fields.
    const response = await backendApi(event).patch<ApiEnvelope<CmsRmbRateSettings>>('/cms/rmb-rate', input, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      maxRedirects: 0,
    })
    setResponseStatus(event, response.status)
    return response.data
  } catch (error) {
    upstreamError(error)
  }
})