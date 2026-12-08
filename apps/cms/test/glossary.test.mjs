import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fixtureEmail, fixturePassword } from './rmb-rate-fixture.mjs'
import { startGlossaryFixture } from './glossary-fixture.mjs'

const path = '/api/cms/glossary'
const missing = `${path}/00000000-0000-4000-8000-000000000000`
let fixture, cookie

function request(route, { method = 'GET', body, session = cookie, origin = fixture.origin } = {}) {
  return fetch(fixture.origin + route, {
    method,
    headers: {
      Origin: origin, ...(session ? { Cookie: session } : {}), Authorization: 'Bearer untrusted-browser-header',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
}

function check(response, status) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  return response
}

async function error(response, status, code) {
  const { data } = await check(response, status).json()
  assert.equal(data.request_id, 'fixture-request')
  assert.equal(data.error.code, code)
  return data.error.fields
}

before(async () => {
  fixture = await startGlossaryFixture()
  const response = await request('/api/auth/login', { method: 'POST', body: { email: fixtureEmail, password: fixturePassword } })
  assert.equal(response.status, 200)
  cookie = response.headers.getSetCookie()[0]?.split(';')[0]
  assert.ok(cookie)
})
after(async () => fixture?.stop())

test('explicit glossary routes enforce sessions and same origin before forwarding', async () => {
  const count = fixture.requests.length
  for (const [method, route] of [['GET', path], ['POST', path], ['PUT', missing], ['DELETE', missing]]) {
    check(await request(route, { method, session: null }), 401)
    if (method !== 'GET') check(await request(route, { method, origin: 'https://foreign.example.test' }), 403)
  }
  assert.equal(fixture.requests.length, count)
  fixture.state.allowCms = false
  try { await error(await request(path), 403, 'FORBIDDEN') } finally { fixture.state.allowCms = true }
  fixture.state.expiredSession = true
  try { await error(await request(path), 401, 'UNAUTHORIZED') } finally { fixture.state.expiredSession = false }
})

test('GET/POST/PUT/DELETE forward envelopes, list parameters, IDs and status using only server credentials', async () => {
  const body = { keyword: 'CBM', articleId: null }
  const empty = await check(await request(`${path}?page=2&limit=3&q=Air%20Waybill`), 200).json()
  assert.deepEqual(empty, { request_id: 'fixture-request', data: { items: [], pagination: { page: 2, limit: 3, total: 0, totalPages: 0 } } })
  const loggedUrl = new URL(fixture.requests.at(-1).path, 'http://localhost')
  assert.deepEqual(Object.fromEntries(loggedUrl.searchParams), { page: '2', limit: '3', q: 'Air Waybill' })
  const { data: entry } = await check(await request(path, { method: 'POST', body }), 201).json()
  assert.deepEqual(fixture.requests.at(-1).body, body)
  assert.equal(entry.article, null)
  assert.deepEqual((await check(await request(`${path}?q=cbm`), 200).json()).data.items, [entry])
  const second = await check(await request(path, { method: 'POST', body: { keyword: 'Air Freight', articleId: fixture.articles[0].id } }), 201).json()
  assert.deepEqual((await check(await request(`${path}?limit=2`), 200).json()).data.items, [second.data, entry])
  const route = `${path}/${entry.id}`
  const updated = { keyword: 'Sea Freight', articleId: fixture.articles[7].id }
  const { data } = await check(await request(route, { method: 'PUT', body: updated }), 200).json()
  assert.equal(data.article.id, updated.articleId)
  assert.equal(data.keyword, updated.keyword)
  assert.deepEqual(fixture.requests.at(-1).body, updated)
  assert.deepEqual(await error(await request(route, { method: 'PUT', body: { keyword: updated.keyword } }), 400, 'VALIDATION_ERROR'), { articleId: ['REQUIRED'] })
  const detached = { keyword: updated.keyword, articleId: null }
  assert.deepEqual((await check(await request(route, { method: 'PUT', body: detached }), 200).json()).data, { ...data, article: null })
  assert.deepEqual(fixture.requests.at(-1).body, detached)
  const response = check(await request(route, { method: 'DELETE' }), 204)
  assert.equal(await response.text(), '')
  assert.equal(fixture.requests.at(-1).path, `/cms/glossary/${entry.id}`)
  check(await request(`${path}/${second.data.id}`, { method: 'DELETE' }), 204)
  for (const request of fixture.requests) assert.ok(fixture.state.secrets.has(request.authorization.slice(7)))
})

test('BFF preserves 400 fields, 409 duplicate, 404 stale edit, and upstream failures', async () => {
  const entry = fixture.add('Air Waybill')
  const body = { keyword: ' air   waybill ', articleId: fixture.articles[0].id }
  const invalid = await error(await request(path, { method: 'POST', body: { ...body, articleId: 'invalid' } }), 400, 'VALIDATION_ERROR')
  assert.deepEqual(invalid, { articleId: ['INVALID_REFERENCE'] })
  await error(await request(path, { method: 'POST', body }), 409, 'GLOSSARY_KEYWORD_CONFLICT')
  await error(await request(missing, { method: 'PUT', body }), 404, 'NOT_FOUND')
  fixture.control.list = 503
  try { await error(await request(path), 503, 'UPSTREAM_FAILURE') } finally { fixture.control.list = 0 }
  fixture.control.list = 'disconnect'
  try { check(await request(path), 502) } finally { fixture.control.list = 0; fixture.entries.delete(entry.id) }
})

test('public picker and category routes remain separate from glossary', async () => {
  const response = check(await request('/api/articles?page=2&limit=6&q=Impor', { session: null }), 200)
  const { data } = await response.json()
  assert.equal(data.items[0].id, fixture.articles[6].id)
  assert.equal(fixture.requests.at(-1).authorization, undefined)
  assert.equal((await request('/api/cms/categories')).status, 200)
  assert.equal((await request('/api/cms/not-allowed')).status, 404)
})