// Build API + CMS, then run only against a fresh disposable local *_test database.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(database.hostname) && database.pathname.endsWith('_test'), 'Requires a disposable local *_test database')
assert.ok(process.env.JWT_ACCESS_SECRET, 'Requires a synthetic JWT secret')
process.env.RMB_RATE_SCHEDULER_ENABLED = 'false'
process.env.RMB_RATE_DEPLOYMENT_ENV = 'development'
process.env.SPACES_AVATAR_PREFIX = 'avatars/cms-integration-test'
delete process.env.API_CO_ID_KEY
delete process.env.GOOGLE_WEB_CLIENT_ID
const { Test } = await import('../../api/node_modules/@nestjs/testing/index.js')
const sharp = createRequire(new URL('../../api/package.json', import.meta.url))('sharp')
const { AppModule } = await import('../../api/dist/app.module.js')
const { PrismaService } = await import('../../api/dist/database/prisma.service.js')
const { SpacesStorage } = await import('../../api/dist/media/spaces-storage.js')
const { configureLogging } = await import('../../api/dist/logging/configure-logging.js')
const { hashPassword } = await import('../../api/dist/auth/password.js')
const objects = new Map()
let uploadFails = false
const module = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(SpacesStorage).useValue({
    publicUrl: key => `https://cdn.example.test/${key}`,
    put: async (key, bytes) => { if (uploadFails) throw new Error('Synthetic storage outage'); objects.set(key, bytes) },
    remove: async key => { objects.delete(key) },
  }).compile()
const api = module.createNestApplication()
let cms
try {
  await configureLogging(api)
  await api.listen(0, '127.0.0.1')
  const db = api.get(PrismaService)
  assert.equal(await db.user.count(), 0, 'Database must be fresh and disposable')
  const password = randomBytes(20).toString('hex')
  const user = await db.user.create({ data: {
    email: 'profile-smoke@example.test', firstName: 'Initial', lastName: 'Writer',
    passwordHash: await hashPassword(password), role: 'STAFF',
    permissionGrants: { create: { permission: 'CMS_ACCESS' } },
    authorProfile: { create: { slug: 'profile-smoke', jobTitle: 'Writer', bio: 'Initial bio', linkedinUrl: '' } },
  } })
  const reservation = createServer()
  reservation.listen(0, '127.0.0.1')
  await once(reservation, 'listening')
  const origin = `http://localhost:${reservation.address().port}`
  await new Promise(resolve => reservation.close(resolve))
  cms = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: new URL(origin).port,
      NUXT_API_BASE_URL: await api.getUrl(), NUXT_CMS_ORIGIN: origin,
      NUXT_APP_SECRET: randomBytes(32).toString('base64url') }, stdio: 'ignore',
  })
  let ready = false
  for (let i = 0; i < 100 && !ready && cms.exitCode === null; i++) {
    ready = await fetch(`${origin}/api/health`).then(res => res.ok).catch(() => false)
    if (!ready) await delay(50)
  }
  assert.ok(ready, 'CMS did not start')
  let cookie
  const request = async (path, status, { method = 'GET', body, headers = {} } = {}) => {
    const response = await fetch(`${origin}/api${path}`, { method, body,
      headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...headers },
      signal: AbortSignal.timeout(15_000) })
    assert.equal(response.status, status, `${method} ${path}: ${await response.clone().text()}`)
    cookie = response.headers.getSetCookie()[0]?.split(';')[0] ?? cookie
    assert.match(response.headers.get('cache-control'), /no-store/)
    return (await response.json()).data
  }
  await request('/auth/login', 200, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password }) })
  const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#886644' } }).png().toBuffer()
  const form = (profile, photo = false) => {
    const parts = new FormData()
    if (profile) parts.append('profile', JSON.stringify(profile))
    if (photo) parts.append('avatar', new Blob([png], { type: 'image/png' }), 'avatar.png')
    return parts
  }
  const saved = await request('/cms/profile', 200, { method: 'PATCH', body: form({ firstName: 'Updated', authorProfile: { bio: 'Changed via CMS' } }, true) })
  assert.equal(saved.firstName, 'Updated')
  assert.equal(saved.authorProfile.bio, 'Changed via CMS')
  assert.ok(saved.avatarUrl.startsWith('https://cdn.example.test/avatars/cms-integration-test/'))
  assert.equal(objects.size, 1)
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id } })
  assert.equal(row.avatarUrl, saved.avatarUrl)
  assert.ok(objects.has(row.avatarObjectKey))
  const sessionResponse = await fetch(`${origin}/api/_auth/session`, { headers: { Cookie: cookie } })
  const publicSession = await sessionResponse.json()
  assert.equal(publicSession.user.firstName, 'Updated')
  assert.equal(publicSession.user.avatarUrl, undefined)
  assert.equal(publicSession.user.authorProfile, undefined)
  assert.equal((await request('/auth/me', 200)).avatarUrl, saved.avatarUrl)
  const invalid = await request('/cms/profile', 400, { method: 'PATCH', body: form({ firstName: 'x' }, true) })
  assert.deepEqual(invalid.error.fields['profile.firstName'], ['MIN_LENGTH'])
  assert.equal(objects.size, 1)
  uploadFails = true
  const failure = await request('/cms/profile', 503, { method: 'PATCH', body: form({ firstName: 'Must not save' }, true) })
  assert.equal(failure.error.code, 'AVATAR_STORAGE_UNAVAILABLE')
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).firstName, 'Updated')
  uploadFails = false
  await request('/cms/profile', 200, { method: 'PATCH', body: form({ removeAvatar: true }) })
  assert.equal(objects.size, 0)
  assert.equal((await request('/auth/me', 200)).avatarUrl, null)
  console.log('Real CMS BFF → NestJS → PostgreSQL with fake storage: combined save, session identity, public account, validation, storage failure atomicity, avatar deletion: OK')
} finally {
  if (cms?.pid && cms.exitCode === null && cms.signalCode === null) { const exited = once(cms, 'exit'); cms.kill(); await exited }
  await api.close()
}
