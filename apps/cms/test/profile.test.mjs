import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { avatarPng, fixtureEmail, fixturePassword, startProfileFixture } from './profile-fixture.mjs'

let fixture
let cookie
const route = '/api/cms/profile'
const cookieOf = response => response.headers.getSetCookie()[0]?.split(';')[0]
function parts(profile, avatar = false) {
  const data = new FormData()
  if (profile !== undefined) data.append('profile', JSON.stringify(profile))
  if (avatar) data.append('avatar', new Blob([avatarPng], { type: 'image/png' }), 'avatar.png')
  return data
}
async function request(path, { method = 'GET', body, origin = fixture.origin, session = cookie, headers = {}, chunked = false } = {}) {
  const result = await fetch(`${fixture.origin}${path}`, {
    method, headers: { Origin: origin, ...(session ? { Cookie: session } : {}), Authorization: 'Bearer ignored-browser-token', ...headers },
    body, ...(chunked ? { duplex: 'half' } : {}), signal: AbortSignal.timeout(15_000),
  })
  if (session === cookie && cookieOf(result)) cookie = cookieOf(result)
  return result
}
async function patch(body, options = {}) { return request(route, { method: 'PATCH', body, ...options }) }
async function login() {
  const response = await request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: fixtureEmail, password: fixturePassword }) })
  assert.equal(response.status, 200)
  cookie = cookieOf(response)
  assert.ok(cookie)
}
async function error(response, status, code) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const detail = (await response.json()).data
  assert.equal(detail.request_id, 'profile-request')
  assert.equal(detail.error.code, code)
  return detail.error
}
before(async () => { fixture = await startProfileFixture(); await login() })
beforeEach(() => {
  Object.assign(fixture.state, { user: structuredClone(fixture.initial), failure: null, getFailure: null, expired: false, allowCms: true, commitThenDisconnect: false, loginExpiry: 900, refreshFailure: null })
})
after(async () => { await fixture?.stop() })

test('guards session and origin and forwards one fixed PATCH with session bearer', async () => {
  const count = fixture.state.writes.length
  assert.equal((await patch(parts({ firstName: 'Writer' }), { session: null })).status, 401)
  assert.equal((await patch(parts({ firstName: 'Writer' }), { origin: 'https://foreign.example.test' })).status, 403)
  assert.equal(fixture.state.writes.length, count)
  const response = await request(`${route}?url=https://ignored.example.test`, { method: 'PATCH', body: parts({ firstName: 'Updated', authorProfile: { bio: 'Updated bio' } }, true) })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const envelope = await response.json()
  assert.equal(envelope.request_id, 'profile-request')
  assert.equal(envelope.data.firstName, 'Updated')
  assert.equal(envelope.data.authorProfile.bio, 'Updated bio')
  const write = fixture.state.writes.at(-1)
  assert.deepEqual(write.fields, ['profile', 'avatar'])
  assert.deepEqual(write.avatar.bytes, avatarPng)
  assert.equal(write.avatar.name, 'avatar.png')
  assert.equal(write.avatar.type, 'image/png')
  assert.notEqual(write.bearer, 'Bearer ignored-browser-token')
  assert.ok(fixture.state.secrets.has(write.bearer.slice(7)))
})

test('supports data-only, avatar-only, removal, and preserves omitted author data', async () => {
  const data = await patch(parts({ lastName: null }))
  assert.equal(data.status, 200)
  assert.equal((await data.json()).data.lastName, null)
  assert.deepEqual(fixture.state.writes.at(-1).fields, ['profile'])
  const photo = await patch(parts(undefined, true))
  assert.equal(photo.status, 200)
  assert.deepEqual(fixture.state.writes.at(-1).fields, ['avatar'])
  assert.ok((await photo.json()).data.avatarUrl)
  const removed = await patch(parts({ removeAvatar: true }))
  assert.equal(removed.status, 200)
  assert.equal((await removed.json()).data.avatarUrl, null)
  assert.deepEqual(fixture.state.user.authorProfile, fixture.initial.authorProfile)
})

test('updates session identity without putting avatar URLs, bio or tokens into the public session', async () => {
  fixture.state.user.avatarUrl = `https://cdn.example.test/${'x'.repeat(2048)}.png`
  await login()
  const saved = await patch(parts({ firstName: 'New name', authorProfile: { bio: 'private-cookie-marker' } }))
  assert.equal(saved.status, 200)
  assert.ok(saved.headers.getSetCookie().every(value => value.length < 4096))
  const session = await (await request('/api/_auth/session')).json()
  assert.equal(session.user.firstName, 'New name')
  assert.equal(session.user.avatarUrl, undefined)
  assert.equal(session.user.authorProfile, undefined)
  const me = await request('/api/auth/me')
  assert.equal(me.status, 200, 'session retains secure access and refresh tokens')
  assert.equal((await me.json()).data.avatarUrl, fixture.state.user.avatarUrl)
  const html = await (await request('/profile')).text()
  for (const secret of fixture.state.secrets)
    for (const value of [JSON.stringify(session), html, fixture.logs()]) assert.ok(!value.includes(secret))
  assert.ok(!JSON.stringify(session).includes('private-cookie-marker'))
})

test('preserves nested field errors and never retries a failed mutation', async () => {
  for (const [status, code] of [[400, 'VALIDATION_ERROR'], [409, 'AUTHOR_PROFILE_REQUIRED'], [413, 'HTTP_ERROR'], [503, 'AVATAR_STORAGE_UNAVAILABLE'], [500, 'UPSTREAM_FAILURE']]) {
    fixture.state.failure = status
    const count = fixture.state.writes.length
    const failure = await error(await patch(parts({ authorProfile: { bio: 'Invalid' } }, true)), status, code)
    if (status === 400) assert.deepEqual(failure.fields, fixture.state.fieldErrors)
    assert.equal(fixture.state.writes.length, count + 1)
  }
  fixture.state.failure = 'disconnect'
  const count = fixture.state.writes.length
  assert.equal((await patch(parts({ firstName: 'Unconfirmed' }))).status, 502)
  assert.equal(fixture.state.writes.length, count + 1)
})

test('preserves API 401/403 and does not replay profile updates', async () => {
  for (const [flag, status, code] of [['expired', 401, 'UNAUTHORIZED'], ['allowCms', 403, 'FORBIDDEN']]) {
    fixture.state[flag] = flag === 'expired'
    const count = fixture.state.paths.filter(path => path === 'PATCH /cms/profile').length
    await error(await patch(parts({ firstName: 'No save' })), status, code)
    assert.equal(fixture.state.paths.filter(path => path === 'PATCH /cms/profile').length, count + 1)
    fixture.state[flag] = flag !== 'expired'
  }
})

test('refreshes an idle session once before forwarding the upload', async () => {
  fixture.state.loginExpiry = 0
  await login()
  fixture.state.loginExpiry = 900
  const count = fixture.state.refreshCalls
  assert.equal((await patch(parts({ firstName: 'After idle' }, true))).status, 200)
  assert.equal(fixture.state.refreshCalls, count + 1)
  assert.equal((await request('/api/auth/me')).status, 200)
})

test('rejects non-multipart and bodies over 6 MiB including chunked input before forwarding', async () => {
  const count = fixture.state.writes.length
  assert.equal((await patch('{}', { headers: { 'Content-Type': 'application/json' } })).status, 415)
  const oversized = new FormData()
  oversized.append('avatar', new Blob([Buffer.alloc(6 * 1024 * 1024 + 1)], { type: 'image/png' }), 'large.png')
  assert.equal((await patch(oversized)).status, 413)
  async function* chunks() { for (let i = 0; i < 7; i++) yield Buffer.alloc(1024 * 1024) }
  assert.equal((await patch(chunks(), { headers: { 'Content-Type': 'multipart/form-data; boundary=fixture' }, chunked: true })).status, 413)
  assert.equal(fixture.state.writes.length, count)
})
