// Build CRM first. Real Nuxt HTTP server; only the upstream auth API is simulated.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { password, startCrmFixture } from './auth-fixture.mjs'

let fixture
const cookieOf = response => response.headers.getSetCookie().find(s => s.startsWith('eth-crm-session='))?.split(';')[0]
async function request(path, { cookie, method = 'GET', body, origin = fixture.origin } = {}) {
  return fetch(fixture.origin + path, {
    method, headers: { ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
  })
}
async function login(kind = 'crm') {
  const response = await request('/api/auth/login', { method: 'POST', body: { email: `${kind}@example.test`, password } })
  assert.equal(response.status, 200)
  const cookie = cookieOf(response)
  assert.ok(cookie)
  return { cookie, response }
}
before(async () => { fixture = await startCrmFixture() })
after(async () => { await fixture?.stop() })
beforeEach(() => { Object.assign(fixture.control, { permissions: null, lifetime: 900, refreshFailure: null }) })

test('anonymous users cannot read CRM identity; health remains independent', async () => {
  const identity = await request('/api/auth/me')
  assert.equal(identity.status, 401)
  assert.match(identity.headers.get('content-type'), /application\/json/)
  const health = await request('/api/health')
  assert.equal(health.status, 200)
  assert.equal((await health.json()).status, 'ok')
  for (const path of ['/', '/login']) {
    const shell = await fetch(fixture.origin + path, { redirect: 'manual', signal: AbortSignal.timeout(15000) })
    assert.equal(shell.status, 200)
    assert.match(shell.headers.get('content-type'), /text\/html/)
    assert.match(await shell.text(), /<title>ETH Cargo CRM<\/title>/)
  }
})

for (const kind of ['customer', 'cms', 'staff']) {
  test(`rejects ${kind} without CRM_ACCESS on the server and revokes the new refresh token`, async () => {
    const count = fixture.refresh.size
    const response = await request('/api/auth/login', { method: 'POST', body: { email: `${kind}@example.test`, password } })
    assert.equal(response.status, 403)
    assert.match(await response.text(), /CRM access required/)
    assert.equal(fixture.refresh.size, count)
    assert.equal((await request('/api/auth/me', { cookie: cookieOf(response) })).status, 401)
  })
}

test('role name ADMIN alone does not grant CRM access', async () => {
  fixture.control.permissions = []
  const response = await request('/api/auth/login', { method: 'POST', body: { email: 'admin@example.test', password } })
  assert.equal(response.status, 403)
})

test('CRM and admin grants work; tokens stay out of responses and public session data', async () => {
  for (const kind of ['crm', 'admin']) {
    const { cookie, response } = await login(kind)
    assert.match(response.headers.get('set-cookie'), /HttpOnly/i)
    assert.match(response.headers.get('set-cookie'), /Secure/i)
    assert.match(response.headers.get('set-cookie'), /SameSite=Lax/i)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.doesNotMatch(await response.text(), /accessToken|refreshToken|secure/)
    const session = await request('/api/_auth/session', { cookie })
    const data = await session.json()
    assert.equal(data.user.role, kind === 'admin' ? 'ADMIN' : 'STAFF')
    assert.doesNotMatch(JSON.stringify(data), /accessToken|refreshToken|secure/)
    assert.equal((await request('/api/auth/me', { cookie })).status, 200)
  }
})

test('invalid credentials, malformed bodies, and login throttling remain meaningful', async () => {
  for (const body of [null, {}, { email: 123, password }])
    assert.equal((await request('/api/auth/login', { method: 'POST', body })).status, 400)
  assert.equal((await request('/api/auth/login', { method: 'POST', body: { email: 'crm@example.test', password: 'wrong' } })).status, 401)
  const limited = await request('/api/auth/login', { method: 'POST', body: { email: 'limited@example.test', password } })
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '30')
})

test('rejects missing or foreign Origin before login/logout', async () => {
  for (const origin of [null, 'https://foreign.example.test']) {
    assert.equal((await request('/api/auth/login', { method: 'POST', origin, body: { email: 'crm@example.test', password } })).status, 403)
    assert.equal((await request('/api/auth/logout', { method: 'POST', origin })).status, 403)
  }
})

test('permission revocation denies an existing session immediately on me', async () => {
  const { cookie } = await login()
  const calls = fixture.control.logoutCalls
  fixture.control.permissions = ['CMS_ACCESS']
  const denied = await request('/api/auth/me', { cookie })
  assert.equal(denied.status, 403)
  assert.ok(fixture.control.logoutCalls > calls)
  assert.equal(cookieOf(denied), 'eth-crm-session=')
})

test('rechecks CRM access after refresh, not only at initial login', async () => {
  fixture.control.lifetime = 0
  const { cookie } = await login()
  fixture.control.permissions = []
  const denied = await request('/api/auth/me', { cookie })
  assert.equal(denied.status, 403)
  assert.equal(cookieOf(denied), 'eth-crm-session=')
})

test('concurrent refreshes with the same sealed cookie share one token rotation', async () => {
  fixture.control.lifetime = 0
  const { cookie } = await login()
  const before = fixture.control.refreshCalls
  const responses = await Promise.all(Array.from({ length: 5 }, () => request('/api/auth/me', { cookie })))
  assert.ok(responses.every(r => r.status === 200))
  assert.equal(fixture.control.refreshCalls - before, 1)
})

test('transient refresh failure preserves the session; invalid refresh clears it', async () => {
  fixture.control.lifetime = 0
  const { cookie } = await login()
  fixture.control.refreshFailure = 503
  const unavailable = await request('/api/auth/me', { cookie })
  assert.equal(unavailable.status, 503)
  assert.notEqual(cookieOf(unavailable), 'eth-crm-session=')
  fixture.control.refreshFailure = 401
  const expired = await request('/api/auth/me', { cookie })
  assert.equal(expired.status, 401)
  assert.equal(cookieOf(expired), 'eth-crm-session=')
})

test('logout revokes refresh token and clears only the CRM cookie', async () => {
  const { cookie } = await login()
  const before = fixture.refresh.size
  const response = await request('/api/auth/logout', { method: 'POST', cookie })
  assert.equal(response.status, 204)
  assert.equal(fixture.refresh.size, before - 1)
  assert.equal(cookieOf(response), 'eth-crm-session=')
  assert.ok(response.headers.getSetCookie().every(c => !c.startsWith('eth-cms-session=')))
})
