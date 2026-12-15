import { createSigningHeaders, DUCKING_GATEWAY_ORIGIN, normalizeProducts, parseSearchParams, SEARCH_PATH } from '../../utils/duckingProducts'
import type { SearchParams } from '../../utils/duckingProducts'
import type { ProductSearchResult } from '../../../shared/types/products'

const MAX_CAPTCHA_TOKEN_LENGTH = 4096
const RATE_LIMIT_WINDOW_MS = 60_000
const MAX_UPSTREAM_REQUESTS_PER_WINDOW = 10
const RATE_LIMIT_COOLDOWN_MS = 60_000
let rateLimitedUntil = 0
const requestTimes: number[] = []

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const params = parseSearchParams(getQuery(event))
  if (!params)
    throw createError({ statusCode: 400, statusMessage: 'Parameter pencarian tidak valid' })

  const token = getHeader(event, 'X-Recaptcha-Token')
  if (!token)
    throw createError({ statusCode: 403, statusMessage: 'Verifikasi keamanan diperlukan', data: { code: 'CAPTCHA_REQUIRED' } })
  if (token.length > MAX_CAPTCHA_TOKEN_LENGTH || !/^[!-~]+$/.test(token) || token.includes(','))
    throw createError({ statusCode: 403, statusMessage: 'Verifikasi keamanan ditolak', data: { code: 'CAPTCHA_REJECTED' } })

  const secret = useRuntimeConfig(event).duckingSigningSecret
  if (!secret)
    throw createError({ statusCode: 503, statusMessage: 'Pencarian produk belum tersedia' })

  const url = new URL(SEARCH_PATH, DUCKING_GATEWAY_ORIGIN)
  url.searchParams.set('source', params.source)
  url.searchParams.set('keyword', params.keyword)
  url.searchParams.set('page_no', String(params.pageNo))
  url.searchParams.set('page_size', String(params.pageSize))
  const now = Date.now()
  if (now < rateLimitedUntil)
    throw createError({ statusCode: 429, statusMessage: 'Pencarian produk sementara dibatasi' })

  while (requestTimes.length && requestTimes[0]! <= now - RATE_LIMIT_WINDOW_MS)
    requestTimes.shift()
  if (requestTimes.length >= MAX_UPSTREAM_REQUESTS_PER_WINDOW)
    throw createError({ statusCode: 429, statusMessage: 'Pencarian produk sementara dibatasi' })
  requestTimes.push(now)

  // Each submitted token must be evaluated by the gateway, even for identical queries.
  return fetchProducts(url, params, secret, token)
})

async function fetchProducts(url: URL, params: SearchParams, secret: string, token: string): Promise<ProductSearchResult> {
  let response: Response
  try {
    response = await fetch(url, {
      headers: { ...createSigningHeaders(secret), 'X-Recaptcha-Token': token },
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    })
  }
  catch {
    throw createError({ statusCode: 502, statusMessage: 'Layanan produk tidak dapat dihubungi' })
  }

  if (response.status === 429)
    rateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS

  if (!response.ok) {
    if (response.status === 403 || response.status === 503) {
      const raw: unknown = await response.json().catch(() => null)
      const code = (raw as { errors?: { code?: unknown } } | null)?.errors?.code
      if (response.status === 403 && (code === 'CAPTCHA_REQUIRED' || code === 'CAPTCHA_REJECTED'))
        throw createError({ statusCode: 403, statusMessage: 'Verifikasi keamanan tidak berhasil', data: { code } })
      if (response.status === 503 && code === 'CAPTCHA_UNAVAILABLE')
        throw createError({ statusCode: 503, statusMessage: 'Verifikasi keamanan sementara tidak tersedia', data: { code } })
    }
    throw createError({ statusCode: 502, statusMessage: 'Layanan produk sedang bermasalah' })
  }

  let raw: unknown
  try {
    raw = await response.json()
  }
  catch {
    throw createError({ statusCode: 502, statusMessage: 'Respons layanan produk tidak valid' })
  }

  const result = normalizeProducts(raw, params)
  if (!result)
    throw createError({ statusCode: 502, statusMessage: 'Respons layanan produk tidak valid' })

  return result
}
