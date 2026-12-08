// Run against a fresh, already migrated local *_test database. Build API and CMS first.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const database = new URL(process.env.DATABASE_URL ?? '')
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(database.hostname) && database.pathname.endsWith('_test'), 'Use a local disposable *_test database')
assert.ok(process.env.JWT_ACCESS_SECRET, 'Set a private test JWT secret')
process.env.RMB_RATE_SCHEDULER_ENABLED = 'false'
process.env.RMB_RATE_DEPLOYMENT_ENV = 'development'
delete process.env.API_CO_ID_KEY
delete process.env.GOOGLE_WEB_CLIENT_ID

const { Test } = await import('../../api/node_modules/@nestjs/testing/index.js')
const { AppModule } = await import('../../api/dist/app.module.js')
const { PrismaService } = await import('../../api/dist/database/prisma.service.js')
const { ArticleObjectStorage } = await import('../../api/dist/articles/article-object-storage.js')
const { configureHttp } = await import('../../api/dist/http/configure-http.js')
const { configureLogging } = await import('../../api/dist/logging/configure-logging.js')
const { hashPassword } = await import('../../api/dist/auth/password.js')

const unavailableStorage = () => { throw new Error('Storage must not be accessed by this smoke test') }
const module = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(ArticleObjectStorage).useValue({ put: unavailableStorage, remove: unavailableStorage })
  .compile()
const api = module.createNestApplication()
let cms

try {
  await configureLogging(api)
  configureHttp(api)
  await api.listen(0, '127.0.0.1')
  const apiOrigin = await api.getUrl()
  const db = api.get(PrismaService)
  assert.equal(await db.user.count(), 0, 'Use a fresh disposable database')
  assert.equal(await db.glossaryEntry.count(), 0, 'Use a fresh disposable database')
  const password = randomBytes(24).toString('hex')
  const passwordHash = await hashPassword(password)
  const createAuthor = number => db.user.create({ data: {
    email: `smoke-author-${number}@example.test`, firstName: `Author ${number}`, passwordHash,
    permissionGrants: { create: { permission: 'CMS_ACCESS' } },
    authorProfile: { create: { slug: `smoke-author-${number}`, jobTitle: 'Writer', bio: '', linkedinUrl: '' } },
  } })
  const [editor, owner] = await Promise.all([createAuthor(1), createAuthor(2)])
  const media = kind => db.mediaAsset.create({ data: {
    kind, objectKey: `smoke/${kind}`, publicUrl: 'https://media.example.test/smoke.webp',
    mimeType: 'image/webp', sizeBytes: 128, width: 800, height: 400, uploadedById: owner.id,
  } })
  const [cover, image] = await Promise.all([media('ARTICLE_COVER'), media('BANNER_ILLUSTRATION')])
  const category = await db.articleCategory.create({ data: { name: 'Smoke', normalizedName: 'smoke', slug: 'smoke' } })
  const banner = await db.articleBanner.create({ data: { title: 'Smoke', description: 'Smoke', imageMediaId: image.id, createdById: owner.id } })
  const articles = await Promise.all(Array.from({ length: 8 }, (_, i) => db.article.create({ data: {
    title: `Smoke Freight ${i + 1}`, slug: `smoke-freight-${i + 1}`, metaDescription: 'Smoke',
    coverImageAlt: 'Smoke', coverMediaId: cover.id, categoryId: category.id, bannerId: banner.id,
    keyPoints: [], bodyHtml: '<p>Smoke</p>', authorId: i === 0 ? owner.id : editor.id,
    publishedAt: new Date(Date.UTC(2020, 0, i + 1)),
  } })))
  const portReservation = createServer()
  portReservation.listen(0, '127.0.0.1')
  await once(portReservation, 'listening')
  const { port } = portReservation.address()
  await new Promise(resolve => portReservation.close(resolve))
  const origin = `http://localhost:${port}`
  cms = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: String(port),
      NUXT_API_BASE_URL: apiOrigin, NUXT_CMS_ORIGIN: origin, NUXT_APP_SECRET: randomBytes(32).toString('base64url') },
    stdio: 'inherit',
  })
  let ready = false
  for (let i = 0; i < 100 && !ready && cms.exitCode === null; i++) {
    ready = await fetch(`${origin}/api/health`).then(r => r.ok).catch(() => false)
    if (!ready) await delay(50)
  }
  assert.ok(ready, 'CMS did not start')
  const request = async (path, status, { method = 'GET', body, cookie } = {}) => {
    const response = await fetch(`${origin}/api${path}`, {
      method, signal: AbortSignal.timeout(12_000), headers: {
        Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}),
      }, body: body ? JSON.stringify(body) : undefined,
    })
    assert.equal(response.status, status, `${method} ${path}`)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return response
  }
  const login = async user => (await request('/auth/login', 200, { method: 'POST', body: { email: user.email, password } }))
    .headers.getSetCookie()[0].split(';')[0]
  const cookie = await login(editor)
  const ownerCookie = await login(owner)
  const target = articles[0]
  const picker = await (await request('/articles?q=Smoke%20Freight&page=2&limit=6', 200)).json()
  const card = picker.data.items.find(article => article.id === target.id)
  assert.equal(card.author.id, owner.id)
  assert.notEqual(card.author.id, editor.id)

  const glossary = '/cms/glossary'
  const list = async (query = '') => (await (await request(glossary + query, 200, { cookie })).json()).data
  const save = async (keyword, articleId, id) => (await (await request(id ? `${glossary}/${id}` : glossary, id ? 200 : 201,
    { cookie, method: id ? 'PUT' : 'POST', body: { keyword, articleId } })).json()).data
  assert.deepEqual((await list()).items, [])
  const first = await save('CBM', null)
  const second = await save('Volume', target.id)
  assert.equal(first.article, null)
  assert.deepEqual((await list('?q=cbm&limit=1')).items, [first])
  assert.deepEqual((await list()).items, [first, second])
  const attached = await save(first.keyword, target.id, first.id)
  assert.deepEqual(attached.article, { id: target.id, slug: target.slug, title: target.title })
  const articlePath = `/cms/articles/${target.id}`
  const expectConflict = async () => {
    const response = await request(articlePath, 409, { cookie: ownerCookie, method: 'DELETE' })
    assert.equal((await response.json()).data.error.code, 'ARTICLE_USED_BY_GLOSSARY')
  }
  await expectConflict()
  assert.deepEqual(await save(first.keyword, null, first.id), first)
  await expectConflict()
  const detachedSecond = await save(second.keyword, null, second.id)
  await request(articlePath, 204, { cookie: ownerCookie, method: 'DELETE' })
  assert.deepEqual((await list()).items, [first, detachedSecond])
  const publicGlossary = await (await fetch(`${apiOrigin}/glossary`)).json()
  assert.deepEqual(publicGlossary.data, [first, detachedSecond])
  assert.equal(await db.article.findUnique({ where: { id: target.id } }), null)
  for (const entry of [first, detachedSecond]) await request(`${glossary}/${entry.id}`, 204, { cookie, method: 'DELETE' })
  assert.deepEqual((await list()).items, [])
  console.log('Real CMS BFF → NestJS → PostgreSQL: nullable lifecycle, cross-author picker page 2, two references, 409 until final detach, 204 article delete, keywords preserved: OK')
} finally {
  if (cms?.pid && cms.exitCode === null && cms.signalCode === null) {
    const exited = once(cms, 'exit')
    cms.kill()
    await exited
  }
  await api.close()
}