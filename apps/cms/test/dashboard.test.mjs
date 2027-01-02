import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fixtureEmail, fixturePassword, startDashboardFixture } from './dashboard-fixture.mjs'

const paths = ['/api/cms/dashboard', '/api/cms/dashboard/articles', '/api/cms/dashboard/changes']
let fixture
let cookie

before(async () => {
  fixture = await startDashboardFixture()
  const response = await fetch(`${fixture.origin}/api/auth/login`, {
    method: 'POST', headers: { origin: fixture.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ email: fixtureEmail, password: fixturePassword }),
  })
  assert.equal(response.status, 200)
  cookie = response.headers.getSetCookie()[0].split(';')[0]
})
after(async () => { await fixture?.stop() })

async function request(path, status = 200, session = cookie) {
  const response = await fetch(fixture.origin + path, {
    headers: { ...(session ? { cookie: session } : {}), authorization: 'Bearer ignored-client-token', accept: 'application/json' },
  })
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control') ?? '', /\bno-store\b/)
  const body = await response.text()
  for (const token of fixture.state.secrets) assert.ok(!body.includes(token), 'session secrets must not reach browser')
  assert.ok(!body.includes(fixture.backendOrigin), 'private upstream origin must not reach browser')
  return JSON.parse(body)
}

test('all three routes require a session before forwarding and deny missing CMS_ACCESS', async () => {
  const count = fixture.state.paths.length
  for (const path of paths) await request(path, 401, null)
  assert.equal(fixture.state.paths.length, count)
  fixture.state.allowCms = false
  try {
    for (const path of paths) assert.equal((await request(path, 403)).data.error.code, 'FORBIDDEN')
  } finally { fixture.state.allowCms = true }
})

test('forwards fixed routes, session bearer, preview limits and pages without rewriting data', async () => {
  const summary = await request(`${paths[0]}?recentArticlesLimit=2&tagsLimit=4`)
  assert.equal(summary.request_id, 'profile-request')
  assert.equal(summary.data.scope, 'ALL_AUTHORS')
  assert.equal(summary.data.totals.articles, 3)
  assert.equal(summary.data.articleStatuses.revisionDrafts, 1)
  assert.equal(summary.data.recentArticles.items.length, 2)
  assert.equal(summary.data.recentArticles.items[0].author.id, 'other')
  assert.equal(summary.data.tags.remaining, 6)
  const articles = (await request(`${paths[1]}?page=2&limit=2`)).data
  assert.equal(articles.items[0].title, null)
  assert.equal(articles.pagination.page, 2)
  const changes = (await request(`${paths[2]}?page=2&limit=2`)).data
  assert.equal(changes.mode, 'LATEST_STATE')
  assert.equal(changes.items[0].changeType, 'SAVED')
  assert.deepEqual(fixture.reads.slice(-3).map(read => read.route), [
    'GET /cms/dashboard?recentArticlesLimit=2&tagsLimit=4', 'GET /cms/dashboard/articles?page=2&limit=2', 'GET /cms/dashboard/changes?page=2&limit=2',
  ])
  for (const { bearer } of fixture.reads) assert.ok(fixture.state.access.has(bearer.slice(7)))
})

test('passes validation and upstream failures through; only real empty responses have zero totals', async () => {
  for (const query of ['?page=0', '?page=1&page=2', '?author=me']) {
    assert.equal((await request(paths[1] + query, 400)).data.error.code, 'VALIDATION_ERROR')
    assert.equal(fixture.reads.at(-1).route, 'GET /cms/dashboard/articles' + query)
  }
  try {
    fixture.scenario.failure = 503
    assert.equal((await request(paths[0], 503)).data.error.code, 'FIXTURE_FAILURE')
    fixture.scenario.failure = -1
    await request(paths[0], 502)
    fixture.scenario.failure = 0
    fixture.scenario.empty = true
    assert.deepEqual((await request(paths[0])).data.totals, { articles: 0, banners: 0, categories: 0, tags: 0 })
  } finally { Object.assign(fixture.scenario, { failure: 0, empty: false }) }
})