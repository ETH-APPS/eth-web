import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const site = 'https://sitemap-fixture.test'
const modifiedAt = '2026-11-30T10:00:00.000Z'
const locations = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
const policySlugs = [
  'terms-and-conditions',
  'privacy-policy',
  'fcl-policy',
  'lcl-policy',
  'air-cargo-policy',
  'sourcing-policy',
  'transfer-rmb-policy',
]

async function startWeb(t, apiUrl, siteUrl = site) {
  const web = spawn(process.execPath, [fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))], {
    env: { ...process.env, NITRO_HOST: '127.0.0.1', NITRO_PORT: '0', NUXT_API_BASE_URL: apiUrl, NUXT_PUBLIC_SITE_URL: siteUrl },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(async () => {
    if (web.exitCode === null) {
      const exited = once(web, 'exit')
      web.kill()
      await exited
    }
  })
  let output = ''
  web.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Build web before testing sitemaps. ${output}`)), 5000)
    web.once('error', error => { clearTimeout(timeout); reject(error) })
    web.once('exit', () => { clearTimeout(timeout); reject(new Error(`Web exited: ${output}`)) })
    web.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk
      const match = output.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
  })
}

test('sitemap index follows published API pagination and article sitemaps cover every URL', async (t) => {
  let total = 105
  let fail = false
  const requests = []
  const slug = index => index === 0 ? 'cargo-&-中文' : `artikel-${index}`
  const api = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    requests.push(url)
    if (fail) return res.writeHead(503).end()
    const page = Number(url.searchParams.get('page'))
    const limit = Number(url.searchParams.get('limit'))
    const start = (page - 1) * limit
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      data: {
        items: Array.from({ length: Math.max(0, Math.min(limit, total - start)) }, (_, index) => ({
          slug: slug(start + index), updatedAt: modifiedAt,
        })),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => api.close())
  const origin = await startWeb(t, `http://127.0.0.1:${api.address().port}`)
  async function read(path, status = 200) {
    const response = await fetch(origin + path)
    assert.equal(response.status, status, path)
    if (status === 200) assert.match(response.headers.get('content-type'), /application\/xml/)
    return response.text()
  }

  const index = await read('/sitemap.xml')
  assert.match(index, /<sitemapindex xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/)
  assert.deepEqual(locations(index), [
    `${site}/sitemap-page.xml`, `${site}/sitemap-legalities.xml`,
    `${site}/sitemap-artikel.xml?page=1`, `${site}/sitemap-artikel.xml?page=2`,
  ])
  assert.equal(requests.length, 1, 'the index must not fetch every article page')

  const first = await read('/sitemap-artikel.xml?page=1')
  const second = await read('/sitemap-artikel.xml?page=2')
  const articleUrls = [...locations(first), ...locations(second)]
  assert.equal(locations(first).length, 100)
  assert.equal(locations(second).length, 5)
  assert.deepEqual(articleUrls, Array.from({ length: total }, (_, index) => `${site}/artikel/${encodeURIComponent(slug(index))}`))
  assert.equal(new Set(articleUrls).size, total)
  assert.deepEqual([...first.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map(match => match[1]), Array(100).fill(modifiedAt))
  assert.equal(await read('/sitemap-artikel.xml'), first)
  assert.deepEqual(requests.map(url => url.searchParams.get('page')), ['1', '1', '2', '1'])
  assert.ok(requests.every(url => url.pathname === '/articles' && url.searchParams.get('limit') === '100' && [...url.searchParams.keys()].length === 2))

  const calls = requests.length
  for (const query of ['page=0', 'page=-1', 'page=1.5', 'page=abc', 'page=', 'page=1&page=2', 'page=1000001', 'page=9007199254740993'])
    await read(`/sitemap-artikel.xml?${query}`, 400)
  assert.equal(requests.length, calls, 'invalid pages must not reach the API')
  await read('/sitemap-artikel.xml?page=3', 404)

  const pages = await read('/sitemap-page.xml')
  const legalities = await read('/sitemap-legalities.xml')
  assert.match(legalities, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/)
  assert.deepEqual(locations(legalities), [
    `${site}/legalities`,
    ...policySlugs.map(slug => `${site}/legalities/${slug}`),
  ])
  assert.equal(locations(pages).length, 17)
  assert.ok(locations(pages).every(url => url !== `${site}/legalities` && !url.startsWith(`${site}/legalities/`)))
  assert.ok(locations(pages).every(url => !url.startsWith(`${site}/terms-and-conditions`)))
  assert.ok(locations(pages).includes(`${site}/artikel`))
  assert.ok(locations(pages).every(url => !url.startsWith(`${site}/artikel/`)))
  const robots = await (await fetch(`${origin}/robots.txt`)).text()
  assert.deepEqual(robots.match(/^Sitemap: .+$/gm), [`Sitemap: ${site}/sitemap.xml`])

  total = 201
  assert.equal(locations(await read('/sitemap.xml')).at(-1), `${site}/sitemap-artikel.xml?page=3`)
  assert.equal(locations(await read('/sitemap-artikel.xml?page=3')).length, 1)
  total = 0
  assert.deepEqual(locations(await read('/sitemap.xml')), [`${site}/sitemap-page.xml`, `${site}/sitemap-legalities.xml`])
  await read('/sitemap-artikel.xml?page=1', 404)

  fail = true
  await read('/sitemap.xml', 503)
  await read('/sitemap-artikel.xml?page=1', 503)
  assert.equal(await read('/sitemap-page.xml'), pages, 'static pages remain available during an API outage')
  assert.equal(await read('/sitemap-legalities.xml'), legalities, 'legalities remain available during an API outage')
})

test('legalities lists canonical policy pages and redirects their legacy URLs', async (t) => {
  const origin = await startWeb(t, 'http://127.0.0.1:1')
  const directory = await fetch(`${origin}/legalities`)
  assert.equal(directory.status, 200)
  const html = await directory.text()

  for (const slug of policySlugs) {
    const path = `/legalities/${slug}`
    assert.ok(html.includes(`href="${path}"`), path)
    const policy = await fetch(origin + path, { redirect: 'manual' })
    assert.equal(policy.status, 200, path)
    assert.ok((await policy.text()).includes(`rel="canonical" href="${site}${path}"`), path)

    const legacyPath = slug === 'terms-and-conditions' ? `/${slug}` : `/terms-and-conditions/${slug}`
    const legacy = await fetch(origin + legacyPath, { redirect: 'manual' })
    assert.equal(legacy.status, 301, legacyPath)
    assert.equal(legacy.headers.get('location'), path)
  }

  const alias = await fetch(`${origin}/syarat-ketentuan`, { redirect: 'manual' })
  assert.equal(alias.status, 301)
  assert.equal(alias.headers.get('location'), '/legalities/terms-and-conditions')
  assert.equal((await fetch(`${origin}/legalities/unknown-policy`)).status, 404)
})

test('production sitemaps require the canonical site URL before contacting the API', async (t) => {
  const origin = await startWeb(t, 'http://127.0.0.1:1', '')
  for (const path of ['/sitemap.xml', '/sitemap-page.xml', '/sitemap-legalities.xml', '/sitemap-artikel.xml?page=1'])
    assert.equal((await fetch(origin + path)).status, 503, path)
  assert.doesNotMatch(await (await fetch(`${origin}/robots.txt`)).text(), /Sitemap:/)
})
