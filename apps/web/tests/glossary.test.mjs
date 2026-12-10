import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalog, entry, site, startGlossaryFixture, startGlossaryWeb, target } from './glossary-fixture.mjs'

async function setup(t, active) {
  const api = await startGlossaryFixture()
  t.after(api.stop)
  const web = await startGlossaryWeb(api.backendOrigin, active)
  t.after(web.stop)
  const get = async (path, status, options) => {
    const response = await fetch(web.origin + path, { signal: AbortSignal.timeout(12_000), ...options })
    assert.equal(response.status, status, path)
    return response
  }
  const html = async (path, status = 200) => (await (await get(path, status)).text()).split('<script type="application/json"')[0]
  return { ...api, get, html }
}

function assertParentCanonical(html) {
  assert.deepEqual([...html.matchAll(/rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [`${site}/glossary`])
}

function glossarySitemapLocations(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(match => match[1])
    .filter(url => /^\/glossary(?:$|\/)/.test(new URL(url).pathname))
}

test('SSR renders full nullable catalog, filters locally, and distinguishes valid letter, 404 and empty', async t => {
  const { state, html } = await setup(t, true)
  const root = await html('/glossary')
  assert.equal([...root.matchAll(/data-glossary-entry=/g)].length, catalog.length)
  assert.equal([...root.matchAll(/<h1[ >]/g)].length, 1)
  assertParentCanonical(root)
  assert.match(root, /href="\/artikel\/panduan-sea-freight"/)
  assert.match(root, /href="\/artikel\/spasi%20%26%20%25"/)
  assert.match(root, /#1 &lt;b&gt;cargo&lt;\/b&gt;/)
  assert.match(root, /View more \(\+23\)/)
  assert.ok(root.indexOf('glossary-title-z') < root.indexOf('glossary-title-other'))
  const search = await html('/glossary?q=SEA%20FREIGHT')
  assert.equal([...search.matchAll(/data-glossary-entry=/g)].length, 3)
  assert.match(search, /3 istilah/)
  assert.match(search, /noindex, follow/)
  assertParentCanonical(search)
  assert.match(search, /href="\/glossary\?letter=c&amp;q=SEA\+FREIGHT"/)
  assert.match(await html('/glossary?letter=b'), /Biaya Sea Freight/)
  assert.match(await html('/glossary?letter=other'), /#1 &lt;b&gt;cargo/)
  const filtered = await html('/glossary?letter=c')
  assert.equal([...filtered.matchAll(/data-glossary-entry=/g)].length, 28)
  assertParentCanonical(filtered)
  const combined = await html('/glossary?letter=c&q=unknown')
  assert.match(combined, /Istilah tidak ditemukan/)
  assertParentCanonical(combined)
  assertParentCanonical(await html('/glossary?letter=other&utm_source=test'))
  for (const path of ['/glossary?letter=a&q=sea', '/glossary?letter=zz', '/glossary?letter=b&letter=c', '/glossary/zz', '/glossary/c/cbm', '/glossary/C']) {
    assert.doesNotMatch(await html(path, 404), /rel="canonical"|data-glossary-entry|application\/ld\+json/)
  }
  state.entries = []
  assert.match(await html('/glossary'), /Belum ada istilah di glosarium/)
  await html('/glossary?letter=c', 404)
  assert.ok(state.reads.every(path => path === '/glossary'))
})

test('legacy letter URL redirects permanently and preserves the keyword', async t => {
  const { state, get } = await setup(t, true)
  const response = await get('/glossary/c?q=sea', 301, { redirect: 'manual' })
  const location = new URL(response.headers.get('location'), response.url)
  assert.equal(location.pathname, '/glossary')
  assert.equal(location.searchParams.get('q'), 'sea')
  assert.equal(location.searchParams.get('letter'), 'c')
  assert.deepEqual(state.reads, [])
})

test('BFF preserves null, ignores query, and fresh SSR reflects attach and detach with same ID', async t => {
  const { state, get, html } = await setup(t, true)
  const path = '/api/glossary?q=anything&letter=z&page=9&limit=1'
  for (const article of [null, target, null]) {
    state.entries = [entry('same', 'CBM', 'C', article)]
    const response = await get(path, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { request_id: 'fixture-glossary', data: state.entries })
    const page = await html('/glossary?letter=c')
    const row = page.match(/<li[^>]*data-glossary-entry="same"[\s\S]*?<\/li>/)?.[0]
    assert.match(row, /CBM/)
    if (article) assert.match(row, /<a[^>]+href="\/artikel\/panduan-sea-freight"[^>]*>CBM<\/a>/)
    else assert.doesNotMatch(row, /<a\b|<button\b|tabindex=|arrow-up-right/)
  }
  assert.deepEqual(state.reads, Array(6).fill('/glossary'))
})

test('upstream outage and invalid response are not an empty catalog or a letter 404', async t => {
  const { state, get, html } = await setup(t, true)
  for (const [mode, status] of [[404, 404], [503, 503], ['disconnect', 502], [200, 502]]) {
    state.mode = mode
    state.entries = [{ id: 'bad', keyword: 'CBM', letter: 'C' }]
    const bff = await get('/api/glossary', status)
    assert.equal(bff.headers.get('cache-control'), 'no-store')
    assert.ok((await bff.json()).error)
    const page = await html('/glossary?letter=c', 502)
    assert.match(page, /Coba lagi/)
    assert.doesNotMatch(page, /Belum ada istilah|rel="canonical"/)
  }
})

test('page sitemap lists only the canonical glossary and does not depend on its API', async t => {
  const { state, get } = await setup(t, true)
  const index = await (await get('/sitemap.xml', 200)).text()
  assert.ok(index.includes(`${site}/sitemap-page.xml`))
  assert.doesNotMatch(index, /sitemap-glossary/)
  const legacy = await get('/sitemap-glossary.xml', 301, { redirect: 'manual' })
  assert.equal(legacy.headers.get('location'), '/sitemap-page.xml')
  const sitemap = await get('/sitemap-page.xml', 200)
  assert.match(sitemap.headers.get('content-type'), /application\/xml/)
  assert.deepEqual(glossarySitemapLocations(await sitemap.text()), [`${site}/glossary`])
  state.mode = 503
  assert.deepEqual(glossarySitemapLocations(await (await get('/sitemap-page.xml', 200)).text()), [`${site}/glossary`])
  assert.deepEqual(state.reads, [])
})

test('disabled feature cannot be enabled by query and never fetches glossary or advertises sitemap', async t => {
  const { state, get, html } = await setup(t, false)
  for (const path of ['/glossary', '/glossary/b?q=sea&enabled=true', '/glossary?letter=b&enabled=true', '/glossary/c/cbm'])
    await get(path, 404, { redirect: 'manual' })
  await get('/api/glossary?enabled=true', 404)
  await get('/sitemap-glossary.xml', 404)
  assert.doesNotMatch(await (await get('/sitemap.xml', 200)).text(), /sitemap-glossary/)
  assert.deepEqual(glossarySitemapLocations(await (await get('/sitemap-page.xml', 200)).text()), [])
  assert.deepEqual(state.reads, [])
})