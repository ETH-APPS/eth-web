import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('import guide reads the current published snapshot on every SSR and preserves its public URL', async (t) => {
  const path = '/cara-import-barang-dari-china'
  const site = 'https://ethcargoindo.com'
  let upstreamStatus = 200
  const guide = {
    key: 'IMPORT_CHINA_GUIDE', title: 'Panduan versi satu', eyebrow: 'Dokumentasi', intro: 'Ringkasan SSR', keyPoints: ['Poin awal'],
    bodyHtml: '<h2 id="persiapan-impor">Persiapan &amp; dokumen</h2><h3 id="barang-boleh-diimpor">Barang</h3><table><thead><tr><th scope="col">Jenis</th></tr></thead><tbody><tr><td>Udara</td></tr></tbody></table>',
    tags: [{ id: 'sample', name: 'Sea Freight', slug: 'sea-freight' }],
    faq: { title: 'Tanya Jawab', subtitle: 'Impor', items: [{ question: 'Pertanyaan pertama?', answerHtml: '<p>Jawaban <strong>pertama</strong>.</p>' }] },
    seoTitle: 'SEO satu', seoDescription: 'Deskripsi satu', seoKeywords: ['impor'],
    author: { id: 'guide-only-author', name: 'Penulis Khusus Panduan', slug: 'penulis-panduan', avatarUrl: 'https://media.example.test/guide.webp', jobTitle: 'Editor', bio: 'Biodata profil panduan.', linkedinUrl: '' },
    publishedAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T01:00:00.000Z', revision: 1,
  }
  const backend = createServer((req, res) => {
    const url = new URL(req.url, site)
    const send = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ request_id: 'fixture', data }))
    if (url.pathname === '/pages/import-china-guide') {
      assert.equal(req.headers.authorization, undefined)
      return send(upstreamStatus, upstreamStatus === 200 ? guide : null)
    }
    if (url.pathname === '/articles') return send(200, { items: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } })
    return send(404, null)
  })
  backend.listen(0, '127.0.0.1')
  await once(backend, 'listening')
  t.after(() => { backend.closeAllConnections(); backend.close() })
  const web = spawn(process.execPath, [fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))], {
    env: { ...process.env, NITRO_HOST: '127.0.0.1', NITRO_PORT: '0', NUXT_API_BASE_URL: `http://127.0.0.1:${backend.address().port}`, NUXT_PUBLIC_SITE_URL: site },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(() => { if (web.exitCode === null) web.kill() })
  const origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Build web before running the guide SSR test')), 5000)
    web.once('exit', () => { clearTimeout(timeout); reject(new Error('Built web exited before listening')) })
    web.stdout.setEncoding('utf8').on('data', (chunk) => {
      const match = chunk.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
  })
  const get = (route = path) => fetch(origin + route, { redirect: 'manual' })
  const first = await get()
  assert.equal(first.status, 200)
  assert.equal(first.headers.get('cache-control'), 'no-store')
  const html = await first.text()
  assert.match(html, /<h1[^>]*>Panduan versi satu<\/h1>/)
  assert.match(html, /<title>SEO satu<\/title>/)
  assert.match(html, /property="og:type" content="article"/)
  assert.match(html, /property="og:title" content="SEO satu"/)
  assert.match(html, /property="og:description" content="Deskripsi satu"/)
  assert.match(html, /name="description" content="Deskripsi satu"/)
  assert.match(html, /name="keywords" content="impor"/)
  assert.equal([...html.matchAll(/<link[^>]+rel="canonical"[^>]*>/g)].length, 1)
  assert.ok(html.includes(`rel="canonical" href="${site}${path}"`))
  assert.match(html, /id="persiapan-impor"/)
  assert.match(html, /id="barang-boleh-diimpor"/)
  assert.match(html, /<th scope="col">Jenis<\/th>/)
  assert.match(html, /\/artikel\/tags\?tag=Sea(?:\+|%20)Freight/)
  assert.match(html, /Jawaban <strong>pertama<\/strong>/)
  assert.doesNotMatch(html, /application\/ld\+json/)
  assert.match(html, /id="complete-guide-author"[^>]*>Penulis Khusus Panduan<\/h2>/)
  const guideCta = html.match(/(<a\b[^>]*>)\s*<span>Konsultasi Gratis<\/span>/)?.[1]
  assert.ok(guideCta)
  assert.match(guideCta, /href="https:\/\/wa\.me\//)
  assert.match(guideCta, /target="_blank"/)
  assert.match(guideCta, /rel="noopener noreferrer"/)
  assert.match(html, /<img[^>]*src="https:\/\/media\.example\.test\/guide\.webp"[^>]*alt="Foto profil Penulis Khusus Panduan"/)
  assert.match(html, /href="\/artikel\/author\/penulis-panduan"[^>]*>\s*Lihat Profil/)
  const profile = await get('/artikel/author/penulis-panduan')
  assert.equal(profile.status, 200)
  const profileHtml = await profile.text()
  assert.match(profileHtml, /id="author-name"[^>]*>Penulis Khusus Panduan<\/h1>/)
  assert.match(profileHtml, /<img[^>]*src="https:\/\/media\.example\.test\/guide\.webp"[^>]*alt="Foto profil Penulis Khusus Panduan"/)
  assert.equal((await get('/artikel/author/tidak-dikenal')).status, 404)
  const alias = await get('/cara-order')
  assert.equal(alias.status, 301)
  assert.equal(alias.headers.get('location'), path)
  assert.equal((await get(`/artikel${path}`)).status, 404)
  assert.ok((await (await get('/sitemap-page.xml')).text()).includes(site + path))
  assert.ok(!(await (await get('/sitemap-artikel.xml')).text()).includes(path))
  guide.title = 'Panduan versi dua'
  guide.seoTitle = 'SEO dua'
  guide.faq = null
  guide.author = null
  const second = await (await get()).text()
  assert.match(second, /<h1[^>]*>Panduan versi dua<\/h1>/)
  assert.match(second, /<title>SEO dua<\/title>/)
  assert.doesNotMatch(second, /Pertanyaan pertama/)
  assert.doesNotMatch(second, /complete-guide-author|application\/ld\+json/)
  upstreamStatus = 404
  assert.equal((await get()).status, 404)
  upstreamStatus = 503
  assert.equal((await get()).status, 502)
})