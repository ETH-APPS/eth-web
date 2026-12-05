import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fixtureEmail, fixturePassword, startRmbRateFixture } from './rmb-rate-fixture.mjs'

const path = '/api/cms/rmb-rate'
let fixture
let cookie

function request(route, { method = 'GET', body, origin = fixture.origin, session = cookie, contentType = 'application/json', chunked = false } = {}) {
  return fetch(`${fixture.origin}${route}`, {
    method,
    headers: {
      Origin: origin, ...(session ? { Cookie: session } : {}),
      ...(body !== undefined ? { 'Content-Type': contentType } : {}),
      Authorization: 'Bearer browser-header-not-for-upstream',
    },
    body: body === undefined ? undefined : chunked ? body : typeof body === 'string' ? body : JSON.stringify(body),
    ...(chunked ? { duplex: 'half' } : {}),
    signal: AbortSignal.timeout(15_000),
  })
}

function patch(body, options) {
  return request(path, { method: 'PATCH', body, ...options })
}

async function detail(response, status, code) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const envelope = (await response.json()).data
  assert.equal(envelope.request_id, 'fixture-request')
  assert.equal(envelope.error.code, code)
  return envelope.error
}

before(async () => {
  fixture = await startRmbRateFixture()
  const response = await request('/api/auth/login', { method: 'POST', body: { email: fixtureEmail, password: fixturePassword } })
  assert.equal(response.status, 200)
  cookie = response.headers.getSetCookie()[0]?.split(';')[0]
  assert.ok(cookie)
})
after(async () => { await fixture?.stop() })

test('guards without a session, rejects foreign origin, and preserves revoked permission errors', async () => {
  const payload = { marginRupiah: 100, expectedVersion: 1 }
  assert.equal((await request(path, { session: null })).status, 401)
  assert.equal((await patch(payload, { session: null })).status, 401)
  assert.equal((await patch(payload, { origin: 'https://foreign.example.test' })).status, 403)
  assert.equal(fixture.state.patches.length, 0)
  fixture.state.allowCms = false
  try {
    await detail(await request(path), 403, 'FORBIDDEN')
    await detail(await patch(payload), 403, 'FORBIDDEN')
  } finally { fixture.state.allowCms = true }
  assert.equal(fixture.state.patches.length, 0)
})

test('static GET and PATCH use fixed paths and session bearer, preserving the single data envelope', async () => {
  const rate = async () => (await (await fetch(`${fixture.backendOrigin}/rmb-rate`)).json()).data
  const beforeSave = await rate()
  assert.equal(beforeSave.estimatedRate, '2931.15')
  const get = await request(`${path}?url=https://ignored.example.test`)
  assert.equal(get.status, 200)
  assert.equal(get.headers.get('cache-control'), 'no-store')
  const initial = await get.json()
  assert.equal(initial.request_id, 'fixture-request')
  assert.equal(initial.data.marginRupiah, 90)
  const payload = { marginRupiah: 100, expectedVersion: initial.data.marginVersion }
  const saved = await patch(payload)
  assert.equal(saved.status, 200)
  assert.equal(saved.headers.get('cache-control'), 'no-store')
  assert.deepEqual(fixture.state.patches.at(-1), payload)
  const savedEnvelope = await saved.json()
  assert.equal(savedEnvelope.data.marginVersion, 2)
  assert.equal(savedEnvelope.data.marginRupiah, 100)
  assert.deepEqual(await (await request(path)).json(), savedEnvelope)
  const updated = await rate()
  assert.equal(updated.estimatedRate, '2941.15')
  assert.equal(updated.adminFeeRmb, '50.00')
  assert.equal(updated.sourceFetchedAt, beforeSave.sourceFetchedAt)
  assert.ok(fixture.state.paths.every(path => /^(?:POST \/auth\/login|GET \/rmb-rate|(?:GET|PATCH) \/cms\/rmb-rate)$/.test(path)))
  const session = await (await request('/api/_auth/session')).text()
  const html = await (await request('/kurs')).text()
  const me = await (await request('/api/auth/me')).text()
  for (const secret of fixture.state.secrets)
    for (const value of [session, html, me, JSON.stringify(savedEnvelope), fixture.logs()])
      assert.ok(!value.includes(secret), 'no credentials in session, HTML, API response, or logs')
})

test('rejects non-JSON, malformed/non-object JSON and oversized bodies (including chunked) before forwarding', async () => {
  const count = fixture.state.patches.length
  assert.equal((await patch('{}', { contentType: 'text/plain' })).status, 415)
  assert.equal((await patch('[]')).status, 400)
  assert.equal((await patch('{')).status, 400)
  assert.equal((await patch({ padding: 'x'.repeat(1024) })).status, 413)
  async function* chunks() { yield Buffer.from('x'.repeat(700)); yield Buffer.from('x'.repeat(700)) }
  assert.equal((await patch(chunks(), { chunked: true })).status, 413)
  assert.equal(fixture.state.patches.length, count)
})

test('preserves validation details, forwards unknown fields, and returns stale-version conflict', async () => {
  const invalid = await detail(await patch({ marginRupiah: -1, expectedVersion: 2 }), 400, 'VALIDATION_ERROR')
  assert.deepEqual(invalid.fields, { marginRupiah: ['INVALID_VALUE'] })
  const extra = await detail(await patch({ marginRupiah: 0, expectedVersion: 2, sellRate: '1.00' }), 400, 'VALIDATION_ERROR')
  assert.deepEqual(extra.fields, { sellRate: ['UNEXPECTED_FIELD'] })
  await detail(await patch({ marginRupiah: 0, expectedVersion: 1 }), 409, 'RMB_MARGIN_VERSION_CONFLICT')
  assert.equal(fixture.state.margin, 100)
})

test('keeps 503/502 and forwards one PATCH only per failed request', async () => {
  const count = fixture.state.patches.length
  fixture.state.failure = 503
  await detail(await patch({ marginRupiah: 0, expectedVersion: 2 }), 503, 'UPSTREAM_FAILURE')
  assert.equal(fixture.state.patches.length, count + 1)
  fixture.state.failure = 'disconnect'
  const response = await patch({ marginRupiah: 0, expectedVersion: 2 })
  assert.equal(response.status, 502)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(fixture.state.patches.length, count + 2)
  fixture.state.failure = null
})

test('expired session never triggers a second PATCH; zero saves even without a source', async () => {
  fixture.state.expiredSession = true
  const forwarded = () => fixture.state.paths.filter(path => path === 'PATCH /cms/rmb-rate').length
  const count = forwarded()
  await detail(await patch({ marginRupiah: 0, expectedVersion: 2 }), 401, 'UNAUTHORIZED')
  assert.equal(forwarded(), count + 1)
  fixture.state.expiredSession = false
  fixture.state.sourceStatus = 'UNAVAILABLE'
  const response = await patch({ marginRupiah: 0, expectedVersion: 2 })
  assert.equal(response.status, 200)
  const { data } = await response.json()
  assert.equal(data.source, null)
  assert.equal(data.effectiveRate, null)
  assert.equal(data.marginRupiah, 0)
  assert.equal((await fetch(`${fixture.backendOrigin}/rmb-rate`)).status, 503)
})