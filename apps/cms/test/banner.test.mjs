import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { bannerPng, defaultBanner, fixtureEmail, fixturePassword, startBannerFixture } from './banner-fixture.mjs'

const MiB = 1024 * 1024
const postRoute = '/api/cms/banners'
const putRoute = `${postRoute}/${defaultBanner.id}`
const boundary = 'cms-banner-test-boundary'
const contentType = `multipart/form-data; boundary=${boundary}`
const desktop = Buffer.alloc(5 * MiB, 0xb5)
const mobile = Buffer.alloc(5 * MiB, 0xe8)
let fixture, session

function multipart(fields, files = {}) {
  return Buffer.concat([
    ...Object.entries(fields).flatMap(([key, value]) => [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`)]),
    ...Object.entries(files).flatMap(([key, value]) => [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"; filename="${key}.png"\r\nContent-Type: image/png\r\n\r\n`), value, Buffer.from('\r\n')]),
    Buffer.from(`--${boundary}--\r\n`),
  ])
}
const base = { title: 'Banner HTTP', description: 'Deskripsi uji' }
function send(path, method, body, opts = {}) {
  return fetch(fixture.origin + path, {
    method, body, headers: { Origin: opts.origin ?? fixture.origin, Cookie: opts.session ?? session ?? '',
      'Content-Type': opts.contentType ?? contentType, Authorization: 'Bearer ignored-browser-token' },
    ...(opts.chunked ? { duplex: 'half' } : {}), signal: AbortSignal.timeout(15_000), redirect: 'manual',
  })
}
async function login() {
  const response = await send('/api/auth/login', 'POST', JSON.stringify({ email: fixtureEmail, password: fixturePassword }), { contentType: 'application/json' })
  assert.equal(response.status, 200)
  session = response.headers.getSetCookie()[0].split(';')[0]
}
async function* chunks(bytes) {
  for (let i = 0; i < bytes.length; i += 64 * 1024) yield bytes.subarray(i, i + 64 * 1024)
}
function check(response, status) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('cache-control'), 'no-store')
}
before(async () => { fixture = await startBannerFixture(); await login() })
after(async () => fixture?.stop())

test('POST and PUT forward two 5 MiB files with boundary, bytes, and alt unmodified', async () => {
  const raw = multipart({ ...base, mobileImageAlt: '  Gambar sintetis  ' }, { image: desktop, mobileImage: mobile })
  assert.ok(raw.length > 6 * MiB && raw.length < 11 * MiB)
  for (const [path, method, chunked, status] of [[postRoute, 'POST', false, 201], [putRoute, 'PUT', true, 200]]) {
    check(await send(path, method, chunked ? chunks(raw) : raw, { chunked }), status)
    const write = fixture.writes.at(-1)
    assert.equal(write.contentType, contentType)
    assert.ok(write.raw.equals(raw))
    assert.deepEqual(write.fields, ['title', 'description', 'mobileImageAlt', 'image', 'mobileImage'])
    assert.ok(write.files.image.bytes.equals(desktop))
    assert.ok(write.files.mobileImage.bytes.equals(mobile))
    assert.equal(write.alt, '  Gambar sintetis  ')
  }
  for (const removeMobileImage of ['false', 'true']) {
    const raw = multipart({ ...base, removeMobileImage })
    check(await send(putRoute, 'PUT', raw), 200)
    assert.equal(fixture.writes.at(-1).remove, removeMobileImage)
    assert.ok(fixture.writes.at(-1).raw.equals(raw))
  }
})

test('forwards link URL verbatim, blank distinctly from omission, and field errors', async () => {
  const linkUrl = `/${'🛳'.repeat(2047)}`
  const raw = multipart({ ...base, mobileImageAlt: 'Alt', linkUrl }, { image: desktop, mobileImage: mobile })
  const response = await send(postRoute, 'POST', raw)
  check(response, 201)
  assert.equal((await response.json()).data.linkUrl, linkUrl)
  assert.ok(fixture.writes.at(-1).raw.equals(raw))
  assert.deepEqual(fixture.writes.at(-1).fields, ['title', 'description', 'mobileImageAlt', 'linkUrl', 'image', 'mobileImage'])

  for (const [fields, expected] of [[{ ...base, linkUrl: '/layanan?q=%2F#cta' }, '/layanan?q=%2F#cta'], [base, '/layanan?q=%2F#cta'], [{ ...base, linkUrl: '' }, null]]) {
    const result = await send(putRoute, 'PUT', multipart(fields))
    check(result, 200)
    assert.equal((await result.json()).data.linkUrl, expected)
    assert.equal(fixture.writes.at(-1).link, fields.linkUrl ?? null)
    assert.deepEqual(fixture.writes.at(-1).files, {})
  }
  const fields = { linkUrl: ['INVALID_FORMAT'] }
  fixture.scenario.failure = { status: 400, code: 'VALIDATION_ERROR', fields }
  try {
    const result = await send(putRoute, 'PUT', multipart({ ...base, linkUrl: '//invalid.test' }))
    check(result, 400)
    assert.deepEqual((await result.json()).data.error.fields, fields)
  } finally { fixture.scenario.failure = null }
})

test('rejects both banner routes above 11 MiB before forwarding, even if chunked', async () => {
  const raw = multipart(base, { image: Buffer.alloc(11 * MiB) })
  const count = fixture.state.paths.length
  for (const [path, method] of [[postRoute, 'POST'], [putRoute, 'PUT']]) {
    for (const chunked of [false, true]) {
      const response = await send(path, method, chunked ? chunks(raw) : raw, { chunked })
      check(response, 413)
      assert.match(await response.text(), /Banner multipart exceeds 11 MiB/)
    }
  }
  assert.equal(fixture.state.paths.length, count)
})

test('other multipart remains 6 MiB and article JSON remains 4 MiB', async () => {
  const raw = multipart(base, { file: Buffer.alloc(6 * MiB) })
  const count = fixture.state.paths.length
  for (const [path, method] of [['/api/cms/profile', 'PATCH'], ['/api/cms/articles/assets', 'POST']]) {
    for (const chunked of [false, true]) check(await send(path, method, chunked ? chunks(raw) : raw, { chunked }), 413)
  }
  const json = Buffer.from(JSON.stringify({ body: 'a'.repeat(4 * MiB) }))
  for (const chunked of [false, true]) {
    check(await send('/api/cms/articles', 'POST', chunked ? chunks(json) : json, { chunked, contentType: 'application/json' }), 413)
  }
  assert.equal(fixture.state.paths.length, count)
})

test('field-specific upstream 413 is not replaced by total request error', async () => {
  for (const [path, method, field] of [[postRoute, 'POST', 'image'], [putRoute, 'PUT', 'mobileImage']]) {
    fixture.scenario.failure = { status: 413, code: 'PAYLOAD_TOO_LARGE', fields: { [field]: ['MAX_SIZE'] } }
    try {
      const count = fixture.writes.length
      const response = await send(path, method, multipart(base, { [field]: Buffer.alloc(5 * MiB + 1) }))
      check(response, 413)
      assert.deepEqual((await response.json()).data.error, { code: 'PAYLOAD_TOO_LARGE', message: 'PAYLOAD_TOO_LARGE', fields: { [field]: ['MAX_SIZE'] } })
      assert.equal(fixture.writes.length, count + 1)
    } finally { fixture.scenario.failure = null }
  }
})

test('banner writes respect Origin, session, permission, refresh and upstream redirect policy', async () => {
  const raw = multipart(base, { image: bannerPng })
  const count = fixture.state.paths.length
  check(await send(postRoute, 'POST', raw, { origin: 'https://wrong.example.test' }), 403)
  check(await send(putRoute, 'PUT', raw, { session: 'eth-cms-session=invalid' }), 401)
  assert.equal(fixture.state.paths.length, count)
  fixture.state.allowCms = false
  try { check(await send(postRoute, 'POST', raw), 403) } finally { fixture.state.allowCms = true }
  fixture.state.loginExpiry = 0
  await login()
  fixture.state.loginExpiry = 900
  const refresh = fixture.state.refreshCalls
  check(await send(postRoute, 'POST', raw), 201)
  assert.equal(fixture.state.refreshCalls, refresh + 1)
  await login()
  fixture.scenario.failure = 'redirect'
  try {
    const response = await send(putRoute, 'PUT', raw)
    assert.equal(response.headers.get('location'), null)
    assert.ok(!fixture.state.paths.some(path => path.includes('/redirect-target')))
  } finally { fixture.scenario.failure = null }
})