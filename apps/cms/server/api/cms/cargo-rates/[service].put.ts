import { createError, getHeader, getRequestWebStream, setHeader, type H3Event } from 'h3'
import type { ApiEnvelope } from '../../../../shared/types/api'
import type { CargoRateConfig } from '../../../../shared/types/cargo-rates'
import { assertSameOrigin, backendApi, upstreamError } from '../../../utils/api'
import { cmsAccessToken } from '../../../utils/auth'

const maxBytes = 8 * 1024

async function readBoundedJson(event: H3Event): Promise<unknown> {
  const reader = getRequestWebStream(event)?.getReader()
  if (!reader) throw createError({ status: 400, statusText: 'JSON body required' })
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        void reader.cancel().catch(() => {})
        throw createError({ status: 413, statusText: 'Cargo rate JSON exceeds 8 KiB' })
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    throw createError({ status: 400, statusText: 'Invalid JSON' })
  }
}

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  assertSameOrigin(event)
  if (getHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    throw createError({ status: 415, statusText: 'JSON required' })
  const token = await cmsAccessToken(event)
  const service = event.context.params?.service
  if (!['FCL', 'LCL', 'AIR'].includes(service ?? ''))
    throw createError({ status: 400, statusText: 'Invalid cargo service' })
  const input = await readBoundedJson(event)
  try {
    const response = await backendApi(event).put<ApiEnvelope<CargoRateConfig>>(`/cms/cargo-rates/${service}`, input, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      maxRedirects: 0,
    })
    return response.data
  } catch (error) {
    upstreamError(error)
  }
})
