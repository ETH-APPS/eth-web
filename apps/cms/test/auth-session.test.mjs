// Exercise the built Nuxt server over HTTP; only the upstream API is simulated.
// Run from the repository root after `pnpm --filter cms build`.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { after, before, test } from 'node:test'

const user = {
  id: 'cms-test-user', email: 'writer@example.test', firstName: 'Writer',
  lastName: null, role: 'STAFF', permissions: ['CMS_ACCESS'], authorProfile: null,
}
const refreshTokens = new Set()
const accessTokens = new Set()
const secret = randomBytes(32).toString('base64url')
let refreshCalls = 0
let refreshFailure = null
let allowCms = true
let cms
let cmsOrigin
let backendOrigin
const articleWrites = []
const scheduledPath = '/cms/articles/6a853c73-db62-450d-b02a-b7cdeeebc4aa'
let scheduledArticle = { title: 'Terjadwal', bodyHtml: '<p>Isi privat</p>', publishedAt: '2099-01-04T02:00:55.000Z', status: 'SCHEDULED' }
const livePath = '/articles/published-revision-fixture'
const revisionArticleId = '1d5b52f1-9813-405c-980d-ef74b5debaf7'
const startRevisionPath = `/cms/articles/${revisionArticleId}/draft`
let liveArticle = { id: revisionArticleId, slug: 'published-revision-fixture', title: 'Judul publik', bodyHtml: '<p>Isi publik</p>', faq: null, publishedAt: '2026-12-02T00:00:00Z', status: 'PUBLISHED' }
let revisionDraft
let liveRevision = 1

function tokens(expiresInSeconds) {
  const accessToken = randomBytes(32).toString('base64url')
  const refreshToken = randomBytes(32).toString('base64url')
  accessTokens.add(accessToken)
  refreshTokens.add(refreshToken)
  return {
    user: { ...user, permissions: allowCms ? ['CMS_ACCESS'] : [] },
    tokenType: 'Bearer', accessToken, refreshToken, expiresInSeconds,
  }
}

const backend = createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = raw ? JSON.parse(raw) : {}
  const send = (status, data) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ data }))
  }
  if (req.url === '/auth/login') return send(200, tokens(0))
  if (req.url === '/auth/refresh') {
    refreshCalls++
    if (refreshFailure === 'disconnect') return req.socket.destroy()
    if (refreshFailure === 'timeout') return
    if (refreshFailure) return send(refreshFailure, {})
    if (!refreshTokens.delete(body.refreshToken)) return send(401, {})
    return send(200, tokens(900))
  }
  if (req.url === '/auth/logout') {
    refreshTokens.delete(body.refreshToken)
    res.writeHead(204).end()
    return
  }
  if (req.url === livePath) return send(200, liveArticle)
  if (!accessTokens.has(req.headers.authorization?.slice(7))) return send(401, {})
  if (req.url === '/auth/me')
    return send(200, { ...user, permissions: allowCms ? ['CMS_ACCESS'] : [] })
  if (req.url.split('?')[0] === '/cms/articles' && req.method === 'GET') {
    const items = [liveArticle, ...(revisionDraft ? [{ ...revisionDraft, status: 'DRAFT' }] : [])]
    return send(200, { items, pagination: { page: 1, limit: 12, total: items.length, totalPages: 1 }, stats: { draft: items.length - 1, published: 1, scheduled: 0, categories: [] } })
  }
  if (req.url === startRevisionPath && req.method === 'POST') {
    if (!allowCms) return send(403, {})
    revisionDraft ??= { id: `revision-${randomBytes(6).toString('hex')}`, articleId: liveArticle.id, title: liveArticle.title, version: 1, baseRevision: liveRevision, payload: { title: liveArticle.title, slug: liveArticle.slug, bodyHtml: liveArticle.bodyHtml, faq: liveArticle.faq } }
    return send(200, revisionDraft)
  }
  if (/^\/cms\/article-drafts\/revision-[a-f0-9]+(?:\/publish)?$/.test(req.url)) {
    if (!revisionDraft || req.url.split('/')[3] !== revisionDraft.id) return send(404, {})
    if (req.method === 'GET') return send(200, revisionDraft)
    const conflict = code => {
      res.writeHead(409, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: { code } }))
    }
    if (body.version !== revisionDraft.version) return conflict('ARTICLE_DRAFT_VERSION_CONFLICT')
    if (req.method === 'PUT') {
      const { version, ...payload } = body
      revisionDraft = { ...revisionDraft, payload, title: payload.title, version: version + 1 }
      return send(200, revisionDraft)
    }
    if (req.url.endsWith('/publish')) {
      assert.equal(Object.hasOwn(body, 'scheduledAt'), false)
      if (revisionDraft.baseRevision !== liveRevision) return conflict('ARTICLE_REVISION_CONFLICT')
      liveArticle = { ...liveArticle, ...revisionDraft.payload }
      liveRevision++
      revisionDraft = undefined
      return send(200, liveArticle)
    }
  }
  if (req.url === scheduledPath) {
    if (!allowCms) return send(403, {})
    if (req.method === 'GET') return send(200, scheduledArticle)
    if (body.scheduledAt && scheduledArticle.status === 'PUBLISHED') {
      res.writeHead(409, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: { code: 'ARTICLE_ALREADY_PUBLISHED' } }))
    }
    articleWrites.push({ path: req.url, body })
    scheduledArticle = { ...scheduledArticle, title: body.title, publishedAt: body.scheduledAt ? new Date(body.scheduledAt).toISOString() : scheduledArticle.publishedAt }
    return send(200, scheduledArticle)
  }
  if (/^\/cms\/(?:articles|article-drafts)(?:\/|$)/.test(req.url) && ['POST', 'PUT'].includes(req.method)) {
    articleWrites.push({ path: req.url, body })
    if (body.faq?.subtitle === 'Reject') {
      res.writeHead(400, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: { code: 'VALIDATION_ERROR', fields: { 'faq.items.0.answerHtml': ['UNSUPPORTED_HTML'] } } }))
    }
    return send(req.method === 'PUT' ? 200 : 201, { id: 'saved-draft' })
  }
  return send(404, {})
})

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `http://127.0.0.1:${server.address().port}`
}

async function startCms() {
  const reservation = createServer()
  cmsOrigin = await listen(reservation)
  await new Promise(resolve => reservation.close(resolve))
  cms = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1',
      NITRO_PORT: new URL(cmsOrigin).port, NUXT_API_BASE_URL: backendOrigin,
      NUXT_CMS_ORIGIN: cmsOrigin, NUXT_APP_SECRET: secret,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let stderr = ''
  cms.stderr.on('data', chunk => { stderr += chunk })
  for (let attempt = 0; attempt < 100; attempt++) {
    if (cms.exitCode !== null) throw new Error(`CMS exited: ${stderr}`)
    try {
      const response = await fetch(`${cmsOrigin}/api/health`)
      if (response.ok) return
    } catch { /* Server is still starting. */ }
    await delay(50)
  }
  throw new Error('CMS did not become healthy')
}

async function stopCms() {
  if (!cms || cms.exitCode !== null) return
  const exited = once(cms, 'exit')
  cms.kill('SIGTERM')
  await exited
}

function cookieOf(response) {
  return response.headers.getSetCookie()
    .find(value => value.startsWith('eth-cms-session='))?.split(';')[0]
}

async function request(path, cookie, method = 'GET', body) {
  return fetch(`${cmsOrigin}${path}`, {
    method,
    headers: {
      Origin: cmsOrigin, ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  })
}

async function login() {
  refreshFailure = null
  allowCms = true
  const response = await request('/api/auth/login', null, 'POST', {
    email: user.email, password: 'test-password',
  })
  assert.equal(response.status, 200)
  const cookie = cookieOf(response)
  assert.ok(cookie, 'login sets an encrypted session cookie')
  assert.match(response.headers.get('set-cookie'), /HttpOnly/i)
  assert.match(response.headers.get('set-cookie'), /Secure/i)
  return cookie
}

before(async () => {
  backendOrigin = await listen(backend)
  await startCms()
})
after(async () => {
  await stopCms()
  backend.closeAllConnections()
  await new Promise(resolve => backend.close(resolve))
})

test('proxies private scheduled detail, content edits, rescheduling and publication conflicts', async () => {
  const path = `/api${scheduledPath}`
  assert.equal((await request(path)).status, 401)
  const cookie = await login()
  const detail = await request(path, cookie)
  assert.equal(detail.status, 200)
  assert.match(detail.headers.get('cache-control'), /no-store/)
  const original = (await detail.json()).data
  assert.equal(original.status, 'SCHEDULED')
  assert.equal(original.bodyHtml, '<p>Isi privat</p>')
  const session = cookieOf(detail) ?? cookie
  const content = await request(path, session, 'PUT', { title: 'Isi baru' })
  assert.equal(content.status, 200)
  assert.equal((await content.json()).data.publishedAt, original.publishedAt)
  assert.equal(Object.hasOwn(articleWrites.at(-1).body, 'scheduledAt'), false)
  const scheduledAt = '2099-01-05T09:30:00+07:00'
  const moved = await request(path, session, 'PUT', { title: 'Jadwal baru', scheduledAt })
  assert.equal(moved.status, 200)
  assert.equal(articleWrites.at(-1).body.scheduledAt, scheduledAt)
  const reread = await request(path, session)
  assert.equal((await reread.json()).data.publishedAt, '2099-01-05T02:30:00.000Z')
  scheduledArticle = { ...scheduledArticle, status: 'PUBLISHED' }
  const conflict = await request(path, session, 'PUT', { title: 'Ditolak', scheduledAt })
  assert.equal(conflict.status, 409)
  assert.equal((await conflict.json()).data.error.code, 'ARTICLE_ALREADY_PUBLISHED')
  const live = await request(path, session)
  assert.equal((await live.json()).data.status, 'PUBLISHED')
  allowCms = false
  try {
    assert.equal((await request(path, session)).status, 403)
  } finally {
    allowCms = true
  }
})

test('lists, starts, saves, reopens and publishes a revision without changing public content before publish', async () => {
  const cookie = await login()
  assert.equal((await request(`/api${startRevisionPath}`, null, 'POST')).status, 401)
  const list = await request('/api/cms/articles', cookie)
  assert.equal(list.status, 200)
  const session = cookieOf(list) ?? cookie
  const [article] = (await list.json()).data.items
  assert.equal(article.status, 'PUBLISHED')
  const start = () => request(`/api/cms/articles/${article.id}/draft`, session, 'POST')
  allowCms = false
  try { assert.equal((await start()).status, 403) } finally { allowCms = true }
  const opened = await start()
  assert.equal(opened.status, 200)
  assert.match(opened.headers.get('cache-control'), /no-store/)
  const draft = (await opened.json()).data
  const draftUrl = `/api/cms/article-drafts/${draft.id}`
  const readPublic = async () => (await (await request(`/api${livePath}`)).json()).data
  const before = await readPublic()
  const changes = { ...draft.payload, title: 'Judul revisi', bodyHtml: '<p>Isi baru</p>', faq: { subtitle: 'FAQ', description: 'Ringkasan', items: [] } }
  const saved = await request(draftUrl, session, 'PUT', { ...changes, version: draft.version })
  assert.equal(saved.status, 200)
  const reopened = (await (await request(draftUrl, session)).json()).data
  assert.deepEqual(reopened.payload, changes)
  assert.equal(reopened.version, draft.version + 1)
  assert.equal((await (await start()).json()).data.id, draft.id)
  assert.deepEqual(await readPublic(), before)
  const stale = await request(draftUrl, session, 'PUT', { ...changes, version: draft.version })
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).data.error.code, 'ARTICLE_DRAFT_VERSION_CONFLICT')
  const published = await request(`${draftUrl}/publish`, session, 'POST', { version: reopened.version })
  assert.equal(published.status, 200)
  assert.deepEqual(await readPublic(), { ...before, ...changes })
  assert.equal((await request(draftUrl, session)).status, 404)
  assert.equal((await (await request('/api/cms/articles', session)).json()).data.stats.draft, 0)

  const next = (await (await start()).json()).data
  assert.notEqual(next.id, draft.id)
  assert.deepEqual(next.payload, changes)
  liveRevision++ // Simulate an update from another API client.
  const skipped = await request(`/api/cms/article-drafts/${next.id}/publish`, session, 'POST', { version: next.version })
  assert.equal(skipped.status, 409)
  assert.equal((await skipped.json()).data.error.code, 'ARTICLE_REVISION_CONFLICT')
  assert.deepEqual((await (await request(`/api/cms/article-drafts/${next.id}`, session)).json()).data, next)
  assert.deepEqual(await readPublic(), { ...before, ...changes })
})

test('refreshes after idle and saves the edit without exposing tokens', async () => {
  const cookie = await login()
  const response = await request('/api/cms/article-drafts', cookie, 'POST', { title: 'Edited' })
  assert.equal(response.status, 201)
  assert.equal((await response.json()).data.id, 'saved-draft')
  const session = await request('/api/_auth/session', cookieOf(response))
  const publicSession = await session.json()
  assert.equal(publicSession.user.id, user.id)
  for (const field of ['secure', 'accessToken', 'refreshToken'])
    assert.ok(!JSON.stringify(publicSession).includes(field), `${field} stays server-side`)
})

test('article and draft proxies preserve FAQ object/null/absence and publish version', async () => {
  const loginCookie = await login()
  const scenarios = [
    ['/api/cms/articles', 'POST', { faq: { subtitle: 'Pengiriman', description: 'Panduan', items: [{ question: 'Kapan?', answerHtml: '<p>Besok</p>' }] } }],
    ['/api/cms/articles/live-id', 'PUT', { faq: null }],
    ['/api/cms/article-drafts', 'POST', { faq: { items: [{}] } }],
    ['/api/cms/article-drafts/draft-id', 'PUT', { title: 'Legacy', version: 1 }],
    ['/api/cms/article-drafts/draft-id/publish', 'POST', { version: 2, scheduledAt: '2099-01-01T00:00:00.000Z' }],
  ]
  let cookie = loginCookie
  for (const [path, method, body] of scenarios) {
    const response = await request(path, cookie, method, body)
    assert.equal(response.status, method === 'PUT' ? 200 : 201)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(articleWrites.at(-1), { path: path.slice(4), body })
    cookie = cookieOf(response) ?? cookie
  }
  const response = await request('/api/cms/articles', cookie, 'POST', { faq: { subtitle: 'Reject' } })
  assert.equal(response.status, 400)
  assert.deepEqual((await response.json()).data.error.fields, { 'faq.items.0.answerHtml': ['UNSUPPORTED_HTML'] })
})

test('rejects over-4-MiB article JSON before forwarding', async () => {
  const cookie = await login()
  const count = articleWrites.length
  const oversized = { bodyHtml: '\u0001'.repeat(500_000), faq: { items: Array.from({ length: 20 }, () => ({ answerHtml: '\u0001'.repeat(10_000) })) } }
  const response = await request('/api/cms/article-drafts', cookie, 'POST', oversized)
  assert.equal(response.status, 413)
  assert.equal(articleWrites.length, count)
})

test('shares one rotation for parallel requests and a late request with the old cookie', async () => {
  const cookie = await login()
  const previousCalls = refreshCalls
  const responses = await Promise.all(Array.from({ length: 5 }, () => request('/api/auth/me', cookie)))
  for (const response of responses) assert.equal(response.status, 200)
  // Simulate another tab/in-flight request that has not received Set-Cookie yet.
  const late = await request('/api/auth/me', cookie)
  assert.equal(late.status, 200)
  assert.equal(refreshCalls - previousCalls, 1)
})

test('bounds reuse of a rotation result and keeps the new session usable', async () => {
  const cookie = await login()
  const rotated = await request('/api/auth/me', cookie)
  assert.equal(rotated.status, 200)
  const freshCookie = cookieOf(rotated)
  assert.ok(freshCookie)
  await delay(15_100)
  const stale = await request('/api/auth/me', cookie)
  assert.equal(stale.status, 401)
  const previousCalls = refreshCalls
  const fresh = await request('/api/auth/me', freshCookie)
  assert.equal(fresh.status, 200)
  assert.equal(refreshCalls, previousCalls, 'valid access tokens do not rotate on every request')
})

test('rechecks permissions even when reusing a recent rotation result', async () => {
  const cookie = await login()
  assert.equal((await request('/api/auth/me', cookie)).status, 200)
  allowCms = false
  const response = await request('/api/auth/me', cookie)
  assert.equal(response.status, 403)
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/)
  allowCms = true
})

test('refreshes after the API rejects a previously valid access token', async () => {
  const cookie = await login()
  const rotated = await request('/api/auth/me', cookie)
  assert.equal(rotated.status, 200)
  accessTokens.clear()
  const previousCalls = refreshCalls
  const response = await request('/api/auth/me', cookieOf(rotated))
  assert.equal(response.status, 200)
  assert.equal(refreshCalls - previousCalls, 1)
})

for (const failure of [503, 'disconnect', 'timeout']) {
  test(`preserves the session on refresh ${failure}, then allows retry`, async () => {
    const cookie = await login()
    refreshFailure = failure
    const failed = await request('/api/cms/article-drafts', cookie, 'POST', { title: 'Edited' })
    assert.equal(failed.status, failure === 503 ? 503 : 502)
    assert.ok(!failed.headers.get('set-cookie')?.includes('Max-Age=0'), 'temporary errors must not delete the session')
    refreshFailure = null
    const retry = await request('/api/cms/article-drafts', cookie, 'POST', { title: 'Edited' })
    assert.equal(retry.status, 201)
  })
}

for (const status of [401, 403]) {
  test(`clears the session on definitive refresh rejection ${status}`, async () => {
    const cookie = await login()
    refreshFailure = status
    const failed = await request('/api/auth/me', cookie)
    assert.equal(failed.status, status)
    assert.match(failed.headers.get('set-cookie'), /Max-Age=0/)
    refreshFailure = null
  })
}

test('clears the session when CMS permission is removed', async () => {
  const cookie = await login()
  allowCms = false
  const response = await request('/api/auth/me', cookie)
  assert.equal(response.status, 403)
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/)
  allowCms = true
})

test('keeps the encrypted session across CMS process replacement with the same secret', async () => {
  const cookie = await login()
  await stopCms()
  await startCms()
  const response = await request('/api/auth/me', cookie)
  assert.equal(response.status, 200)
})

test('logout revokes the refresh token and removes the cookie', async () => {
  const cookie = await login()
  const response = await request('/api/auth/logout', cookie, 'POST')
  assert.equal(response.status, 204)
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/)
  const replay = await request('/api/auth/me', cookie)
  assert.equal(replay.status, 401)
})
