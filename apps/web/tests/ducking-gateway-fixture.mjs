import { createHmac } from 'node:crypto'

const origin = process.env.FIXTURE_WEB_ORIGIN
const fetchOriginal = globalThis.fetch
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.origin === origin) return fetchOriginal(input, options)
  if (url.origin !== 'https://gateway.ducking.id') return new Response(null, { status: 503 })

  const headers = new Headers(options?.headers)
  const timestamp = headers.get('x-timestamp')
  const nonce = headers.get('x-nonce')
  const signature = createHmac('sha256', 'fixture-signing')
    .update(`GET:${url.pathname}:${timestamp}:${nonce}:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`)
    .digest('hex')
  if (headers.get('x-client-app') !== 'ethcargoindo' || !/^\d{10}$/.test(timestamp ?? '') || !nonce || headers.get('x-signature') !== signature)
    return new Response(null, { status: 401 })

  const token = headers.get('x-recaptcha-token')
  const image = 'https://fixture.invalid/product.svg'
  if (url.pathname === '/api/v2/products/toplist/all') {
    if (token) return new Response(null, { status: 400 })
    return Response.json({ success: true, data: { hot: { products: [{ item_id: '1', title: 'Fixture Top List', img_url: image, sold_out: 12 }] } } })
  }
  if (url.pathname !== '/api/v2/products/search') return new Response(null, { status: 404 })
  const code = ({ 'fixture-required': 'CAPTCHA_REQUIRED', 'fixture-rejected': 'CAPTCHA_REJECTED', 'fixture-unavailable': 'CAPTCHA_UNAVAILABLE' })[token]
  if (code) return Response.json({ success: false, errors: { code, private: 'do-not-forward' } }, { status: code === 'CAPTCHA_UNAVAILABLE' ? 503 : 403 })
  if (!/^fixture-token-\d+$/.test(token ?? '')) return new Response(null, { status: 401 })
  if (url.searchParams.get('keyword') === 'cooldown') return new Response(null, { status: 429 })
  await new Promise(resolve => setTimeout(resolve, 50))
  return Response.json({ success: true, data: { products: [{ product_id: '2', product_name: `Fixture ${url.searchParams.get('source')} ${token.split('-').at(-1)}`, image_url: image, price_idr: 10000 }] } })
}