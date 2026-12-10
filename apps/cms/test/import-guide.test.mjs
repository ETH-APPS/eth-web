import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixtureEmail, fixturePassword, startRmbRateFixture } from './rmb-rate-fixture.mjs'

test('guide BFF forwards one same-origin live save, preserves the legacy draft and passes through conflicts', async (t) => {
  const path = '/api/cms/pages/import-china-guide'
  const key = 'IMPORT_CHINA_GUIDE'
  const draft = { title: 'Draft lama' }
  let guide = { key, draft, published: { title: 'Terbit sebelumnya' }, version: 1 }
  const forwarded = []
  const fixture = await startRmbRateFixture({
    handleCmsRequest({ req, body, send, fail }) {
      const backendPath = path.slice(4)
      if (req.url !== backendPath) return false
      forwarded.push([req.method, req.url])
      if (req.method !== 'GET') {
        if (body.version !== guide.version) { fail(409, 'GUIDE_VERSION_CONFLICT'); return true }
        guide = { ...guide, published: body.content, version: guide.version + 1 }
      }
      send(200, { data: guide })
      return true
    },
  })
  t.after(() => fixture.stop())
  let cookie
  function get(route, method = 'GET', data, origin = fixture.origin) {
    return fetch(fixture.origin + route, {
      method,
      headers: { origin, authorization: 'Bearer ignored-browser-token', ...(cookie ? { cookie } : {}), ...(data ? { 'content-type': 'application/json' } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    })
  }
  const unauthenticated = await get(path)
  assert.equal(unauthenticated.status, 401)
  const login = await get('/api/auth/login', 'POST', { email: fixtureEmail, password: fixturePassword })
  assert.equal(login.status, 200)
  cookie = login.headers.getSetCookie()[0].split(';')[0]
  assert.equal((await get(path, 'PUT', { version: 1, content: {} }, 'https://other.test')).status, 403)
  assert.equal((await get(path, 'PUT')).status, 415)
  assert.deepEqual(forwarded, [])
  const read = await get(path)
  assert.equal(read.headers.get('cache-control'), 'no-store')
  assert.deepEqual((await read.json()).data, guide)
  const content = { title: 'Perubahan publik', faq: { title: 'FAQ' } }
  const save = await get(path, 'PUT', { version: 1, content })
  assert.equal(save.status, 200)
  assert.deepEqual((await save.json()).data, { key, draft, published: content, version: 2 })
  const stale = await get(path, 'PUT', { version: 1, content: { title: 'Versi basi' } })
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).data.error.code, 'GUIDE_VERSION_CONFLICT')
  assert.deepEqual((await (await get(path)).json()).data, { key, draft, published: content, version: 2 })
})