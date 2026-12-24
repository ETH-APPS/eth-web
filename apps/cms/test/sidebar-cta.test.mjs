import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fixtureEmail, fixturePassword, startSidebarCtaFixture } from './sidebar-cta-fixture.mjs'

const path = '/api/cms/article-sidebar-cta'
const boundary = 'sidebar-cta-fixture-boundary'
const type = `multipart/form-data; boundary=${boundary}`
const MiB = 1024 * 1024
let fixture, session

function multipart(fields, bytes) {
  return Buffer.concat([
    ...Object.entries(fields).map(([key, value]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`)),
    ...(bytes ? [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="sidebar.png"\r\nContent-Type: image/png\r\n\r\n`), bytes, Buffer.from('\r\n')] : []),
    Buffer.from(`--${boundary}--\r\n`),
  ])
}
const data = (version, linkUrl = '', openInNewTab = 'false') => ({ version: String(version), imageAlt: '  Gambar sintetis é  ', linkUrl, openInNewTab })
function send(method = 'GET', body, options = {}) {
  return fetch(fixture.origin + path, { method, body, signal: AbortSignal.timeout(15_000), redirect: 'manual',
    headers: { Origin: options.origin ?? fixture.origin, Cookie: options.cookie ?? session, Authorization: 'Bearer browser-token', ...(body ? { 'Content-Type': type } : {}) },
    ...(options.chunked ? { duplex: 'half' } : {}),
  })
}
async function login() {
  const response = await fetch(`${fixture.origin}/api/auth/login`, { method: 'POST', headers: { Origin: fixture.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: fixtureEmail, password: fixturePassword }) })
  assert.equal(response.status, 200)
  const cookie = response.headers.getSetCookie()[0]
  assert.match(cookie, /HttpOnly/i)
  return cookie.split(';')[0]
}
async function check(response, expected) {
  assert.equal(response.status, expected)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  return response.json()
}
async function* chunks(raw) {
  for (let i = 0; i < raw.length; i += 64 * 1024) yield raw.subarray(i, i + 64 * 1024)
}

before(async () => { fixture = await startSidebarCtaFixture(); session = await login() })
after(async () => fixture?.stop())

test('GET initial and configured singleton; PUT preserves all multipart bytes with a 5 MiB image and without an image', async () => {
  assert.deepEqual((await check(await send(), 200)).data, fixture.settings)
  const bytes = Buffer.alloc(5 * MiB, 0xb7)
  const linked = data(0, 'https://wa.me/62123?text=Halo%20ETH#cta', 'true')
  const raw = multipart(linked, bytes)
  const saved = (await check(await send('PUT', raw), 200)).data
  assert.equal(saved.version, 1)
  assert.equal(saved.openInNewTab, true)
  assert.deepEqual((await check(await send(), 200)).data, saved)
  const clear = data(1)
  const next = multipart(clear)
  assert.equal((await check(await send('PUT', next), 200)).data.linkUrl, null)
  for (const [i, body, fields] of [[0, raw, linked], [1, next, clear]]) {
    const write = fixture.writes[i]
    assert.deepEqual(write.raw, body)
    assert.deepEqual(write.fields, fields)
    assert.deepEqual(write.keys, [...Object.keys(fields), ...(i === 0 ? ['image'] : [])])
    assert.equal(write.contentType, type)
    assert.match(write.token, /^Bearer /)
    assert.notEqual(write.token, 'Bearer browser-token')
  }
  assert.deepEqual(fixture.writes[0].bytes, bytes)
  assert.equal(fixture.writes[1].bytes, null)
  assert.equal(fixture.settings.image.id, saved.image.id)
})

test('rejects total above 6 MiB, Content-Length and chunked, without reaching the upstream', async () => {
  const raw = multipart(data(2), Buffer.alloc(6 * MiB))
  const before = fixture.writes.length
  for (const chunked of [false, true]) {
    const response = await check(await send('PUT', chunked ? chunks(raw) : raw, { chunked }), 413)
    assert.match(JSON.stringify(response), /Upload too large/)
  }
  assert.equal(fixture.writes.length, before)
  const upstream = await check(await send('PUT', multipart(data(2), Buffer.alloc(5 * MiB + 1))), 413)
  assert.equal(upstream.data.error.code, 'PAYLOAD_TOO_LARGE')
  assert.deepEqual(upstream.data.error.fields.image, ['MAX_SIZE'])
})

test('preserves upstream error details, prevents redirects, and does not replay a write', async () => {
  const raw = multipart(data(0))
  const conflict = await check(await send('PUT', raw), 409)
  assert.equal(conflict.data.error.code, 'ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT')
  try {
    for (const status of [400, 401, 403, 500, 502]) {
      fixture.scenario.put = status
      const before = fixture.writes.length
      const body = await check(await send('PUT', raw), status)
      assert.equal(body.data.error.code, status === 400 ? 'VALIDATION_ERROR' : 'PUT_FAILED')
      assert.equal(fixture.writes.length, before + 1)
    }
    fixture.scenario.get = fixture.scenario.put = 'redirect'
    for (const [method, body] of [['GET', undefined], ['PUT', raw]]) {
      const response = await send(method, body)
      await check(response, 307)
      assert.equal(response.headers.get('location'), null)
    }
    assert.ok(!fixture.state.paths.some(path => path.includes('must-not-follow')))
  } finally { fixture.scenario.get = fixture.scenario.put = null }
})

test('origin and session guards hold; expired access refreshes before one write', async () => {
  const raw = multipart(data(fixture.settings.version))
  const before = fixture.writes.length
  await check(await send('PUT', raw, { origin: 'https://foreign.example.test' }), 403)
  await check(await send('PUT', raw, { cookie: 'eth-cms-session=invalid' }), 401)
  await check(await send('GET', undefined, { cookie: '' }), 401)
  assert.equal(fixture.writes.length, before)
  fixture.state.loginExpiry = 1
  const cookie = await login()
  const count = fixture.state.refreshCalls
  await check(await send('PUT', raw, { cookie }), 200)
  assert.equal(fixture.state.refreshCalls, count + 1)
  assert.equal(fixture.writes.length, before + 1)
})