import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const site = 'https://web-fixture.test'
const widya = { id: 'fa81fc25-129a-40fc-a413-517a886b2b98', name: 'Widya Nuraini', slug: 'widya-nuraini', avatarUrl: 'https://media.example.test/widya.webp', jobTitle: 'Editor', bio: 'Tentang Widya', linkedinUrl: '' }
const baariq = { id: 'a1c9a905-ba09-41ed-a0f6-b20175884ca7', name: 'Baariq Ayumi', slug: 'baariq-ayumi', jobTitle: 'Editor', bio: 'Tentang Baariq', linkedinUrl: '' }
const authorArticle = (author, slug) => ({
  id: slug, slug, title: `Artikel ${slug}`, author,
  publishedAt: '2025-01-01T00:00:00Z', tags: [], cover: { url: '/cover.png' }, coverImageAlt: 'Sampul fixture',
})
const nofollowLink = '<a href="/artikel/kedua" target="_blank" rel="noopener noreferrer nofollow">Referensi pilihan</a>'
const ordinaryLink = '<a href="/artikel/kedua" target="_blank" rel="noopener noreferrer">Referensi biasa</a>'
const sponsoredLink = '<a href="https://example.test/paid" target="_blank" rel="noopener noreferrer sponsored">Referensi sponsor</a>'
const qualifiedLink = '<a href="/artikel/kedua" target="_blank" rel="noopener noreferrer nofollow sponsored">Referensi sponsor nofollow</a>'
const adjustableLinks = ['', 'noopener', 'noreferrer', 'sponsored', 'nofollow sponsored']
  .map(rel => `<a href="/artikel/kedua" target="_blank" rel="${rel}">Pilihan atribut ${rel || 'kosong'}</a>`)
const bodyLinks = [nofollowLink, ordinaryLink, sponsoredLink, qualifiedLink, ...adjustableLinks].join(' ')
const mobileMedia = { id: 'mobile', kind: 'BANNER_ILLUSTRATION', url: '/banner-mobile.webp', mimeType: 'image/webp', sizeBytes: 1024, width: 480, height: 280 }
const answer = '<p><strong>Tebal</strong> dan <em>miring</em> — 中文 📦<br>Baris kedua</p>'
  + '<ul><li><a href="/artikel/kedua" target="_blank" rel="noopener noreferrer">Internal</a></li></ul>'
  + '<ol><li><a href="https://example.test/" target="_blank" rel="noopener noreferrer">Eksternal</a></li></ol>'
  + `<p>${'<a href="/artikel/kedua" target="_blank" rel="noopener noreferrer">Baca</a>'.repeat(160)} Akhir jawaban.</p>`

test('published FAQ renders in raw article HTML with existing metadata and HTTP errors', async (t) => {
  const detailRequests = []
  const ctaRequests = []
  let ctaResponse = { request_id: 'cta-fixture', data: null }
  let ctaStatus = 200
  let subtitle = 'Pengantar pertama'
  const api = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost')
    const send = (data, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ data }))
    if (pathname === '/article-sidebar-cta') {
      ctaRequests.push({ url: req.url, auth: req.headers.authorization, cookie: req.headers.cookie })
      if (ctaStatus === 'disconnect') return req.socket.destroy()
      return res.writeHead(ctaStatus, { 'content-type': 'application/json' }).end(JSON.stringify(ctaResponse))
    }
    if (pathname.startsWith('/authors/')) {
      const slug = pathname.split('/').at(-1)
      const author = [widya, baariq].find(author => author.slug === slug || `author-${author.id}` === slug || `previous-${author.slug}` === slug)
      if (slug === 'resolver-failure') return send(null, 503)
      return author ? send({ slug: author.slug }) : send(null, 404)
    }
    if (pathname === '/articles')
      return send({ items: [authorArticle(widya, 'pertama'), authorArticle(baariq, 'kedua')], pagination: { page: 1, limit: 100, total: 2, totalPages: 1 } })
    if (!pathname.startsWith('/articles/')) return send(null, 404)
    const slug = pathname.split('/').at(-1)
    detailRequests.push(slug)
    if (slug === 'upstream-error') return send(null, 503)
    if (slug === 'hilang' || slug === 'terjadwal') return send(null, 404)
    const cover = { id: 'cover', url: '/cover.png', width: 1600, height: 800 }
    const article = {
      id: slug, slug, title: `Artikel ${slug}`, metaDescription: 'Ringkasan fixture',
      seoTitle: `SEO ${slug}`, seoDescription: 'Deskripsi fixture', seoKeywords: ['logistik'],
      publishedAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-02T00:00:00Z',
      cover, coverImageAlt: 'Sampul fixture', tags: [], keyPoints: [],
      bodyHtml: `<h2>Bagian isi fixture</h2><p>Isi artikel tetap tampil. ${bodyLinks}</p><h3>Subbagian isi fixture</h3>`,
      author: slug === 'kedua' ? baariq : widya,
      banner: { id: 'banner', title: 'Banner', description: 'Deskripsi banner', image: cover },
    }
    if (slug === 'baru-terbit') article.updatedAt = article.publishedAt
    if (slug === 'pertama') Object.assign(article.banner, { mobileImage: mobileMedia, mobileImageAlt: 'Ilustrasi impor & ekspor' })
    if (slug === 'nonaktif') Object.assign(article.banner, { mobileImage: null, mobileImageAlt: null })
    if (slug === 'malformed') Object.assign(article.banner, { mobileImage: { ...mobileMedia, width: 0 }, mobileImageAlt: 'Tidak layak tampil' })
    if (slug === 'banner-linked') Object.assign(article.banner, { mobileImage: mobileMedia, mobileImageAlt: 'Banner dari CMS', linkUrl: '/artikel/kedua?from=banner&ref=%2f#kontak' })
    if (slug === 'banner-http') article.banner.linkUrl = 'http://example.test/contact#hello'
    if (slug === 'banner-whatsapp') article.banner.linkUrl = 'https://wa.me/62123?text=Halo%20CMS'
    if (slug === 'banner-null') article.banner.linkUrl = null
    if (slug === 'banner-invalid') Object.assign(article.banner, { mobileImage: mobileMedia, linkUrl: 'javascript:alert(1)' })
    if (slug === 'edit-hari-sama') {
      article.publishedAt = '2025-01-01T20:00:00Z'
      article.updatedAt = '2025-01-02T03:00:00Z'
    }
    if (slug === 'edit-hari-berikutnya') {
      article.publishedAt = '2025-01-01T16:59:00Z'
      article.updatedAt = '2025-01-01T17:00:00Z'
    }
    const single = { subtitle: 'Pengantar kedua', description: 'Deskripsi FAQ kedua', items: [{ question: 'Pertanyaan kedua?', answerHtml: '<p>Jawaban kedua.</p>' }] }
    if (slug === 'pertama') article.faq = { subtitle, description: 'Deskripsi FAQ pertama', items: [{ question: 'Pertanyaan pertama?', answerHtml: answer }, { question: 'Pertanyaan tambahan?', answerHtml: '<p>Jawaban tambahan.</p>' }] }
    if (slug === 'kedua') article.faq = single
    if (slug === 'tanpa-deskripsi') article.faq = { subtitle: single.subtitle, items: single.items }
    if (slug === 'deskripsi-kosong') article.faq = { ...single, description: ' \n ' }
    if (slug === 'nonaktif') article.faq = null
    if (slug === 'kosong') article.faq = { ...single, items: [] }
    if (slug === 'malformed') article.faq = { ...single, items: [{ question: 'Tidak valid?', answerHtml: false }] }
    send(article)
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => api.close())

  const web = spawn(process.execPath, [fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))], {
    env: { ...process.env, NITRO_HOST: '127.0.0.1', NITRO_PORT: '0', NUXT_API_BASE_URL: `http://127.0.0.1:${api.address().port}`, NUXT_PUBLIC_SITE_URL: site },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(() => { if (web.exitCode === null) web.kill() })
  let output = ''
  web.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
  const origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Built web did not start: ${output}`)), 5000)
    web.once('exit', () => { clearTimeout(timeout); reject(new Error(`Build web before the SSR test. ${output}`)) })
    web.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk
      const match = output.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
  })

  async function read(slug, status = 200) {
    const response = await fetch(`${origin}/artikel/${slug}`)
    assert.equal(response.status, status, slug)
    return response.text()
  }
  const section = html => html.match(/<section id="article-faq"[^>]*>[\s\S]*?<\/section>/)?.[0]
  const html = await read('pertama')
  assert.match(html, /<img[^>]*src="https:\/\/media\.example\.test\/widya\.webp"[^>]*alt="Foto profil Widya Nuraini"/)
  assert.ok(html.includes(`<h2 id="article-section-1">Bagian isi fixture</h2><p>Isi artikel tetap tampil. ${bodyLinks}</p>`))
  const faq = section(html)
  assert.ok(faq)
  assert.match(faq, /<section\b[^>]*aria-labelledby="article-faq-title"/)
  assert.match(faq, /<h2\b[^>]*id="article-faq-title"[^>]*>Pengantar pertama<\/h2>/)
  assert.match(faq, /<\/h2><p\b[^>]*>Deskripsi FAQ pertama<\/p>/)
  assert.doesNotMatch(faq, /<h2\b[^>]*>FAQ<\/h2>/)
  assert.ok(answer.length > 10_000 && faq.includes(answer))
  assert.ok(faq.indexOf('Pertanyaan pertama?') < faq.indexOf('Pertanyaan tambahan?'))
  assert.match(faq, /id="article-faq-answer-0" aria-hidden="true" inert/)
  assert.match(faq, /id="article-faq-answer-1" aria-hidden="false"/)
  const positions = [
    html.indexOf('Isi artikel tetap tampil.'),
    html.indexOf('Deskripsi banner'),
    html.indexOf(faq),
    html.indexOf('id="article-author-title"'),
    html.indexOf('id="related-articles-title"'),
  ]
  assert.ok(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1])))
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1)
  assert.equal([...html.matchAll(/rel="canonical"/g)].length, 1)
  assert.ok(html.includes(`${site}/artikel/pertama`))
  assert.match(html, /"@type":"BlogPosting"/)
  assert.doesNotMatch(html, /"@type":"FAQPage"/)
  assert.match(html, /<title>SEO pertama<\/title>/)
  assert.match(html, /name="keywords" content="logistik"/)
  assert.match(html, /property="og:image" content="https:\/\/web-fixture\.test\/cover\.png"/)
  assert.match(html, /"image":"https:\/\/web-fixture\.test\/cover\.png"/)
  const mobile = html.match(/<div class="-mx-4 mt-8 lg:hidden"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ''
  assert.match(mobile, /^<img\b[^>]*src="\/banner-mobile\.webp"[^>]*alt="Ilustrasi impor &amp; ekspor"[^>]*width="480"[^>]*height="280"[^>]*>$/)
  assert.match(html, /<section[^>]*aria-labelledby="illustrated-cta-[^"]+"[^>]*class="hidden lg:block/)
  assert.doesNotMatch(html, /<section[^>]*id="article-mobile-quote"/)
  assert.ok(html.indexOf(mobile) > positions[1] && html.indexOf(mobile) < positions[2])
  assert.deepEqual(detailRequests, ['pertama'])

  const articleCtas = markup => [...markup.matchAll(/(<a\b[^>]*>)\s*<span>Konsultasi Gratis<\/span>/g)].map(match => match[1])
  function assertCta(anchor, href) {
    assert.ok(anchor?.includes(`href="${href.replaceAll('&', '&amp;')}"`), anchor)
    assert.match(anchor, /\btarget="_blank"/)
    assert.match(anchor, /\brel="nofollow noopener noreferrer"/)
  }
  const defaultHref = articleCtas(html)[0].match(/href="([^"]+)"/)[1]
  assert.match(defaultHref, /^https:\/\/wa\.me\/6281323459722\?text=/)
  assertCta(articleCtas(html)[0], defaultHref)
  const internal = '/artikel/kedua?from=banner&ref=%2f#kontak'
  const linked = await read('banner-linked')
  assert.equal(articleCtas(linked).length, 1)
  assertCta(articleCtas(linked)[0], internal)
  const mobileAnchor = linked.match(/(<a\b[^>]*>)<img\b[^>]*src="\/banner-mobile\.webp"[^>]*alt="Banner dari CMS"[^>]*><\/a>/)?.[1]
  assertCta(mobileAnchor, internal)
  for (const [slug, href] of [['banner-http', 'http://example.test/contact#hello'], ['banner-whatsapp', 'https://wa.me/62123?text=Halo%20CMS'], ['banner-null', defaultHref], ['legacy', defaultHref]]) {
    const anchors = articleCtas(await read(slug))
    assert.equal(anchors.length, 2, slug)
    anchors.forEach(anchor => assertCta(anchor, href))
  }
  const invalid = await read('banner-invalid')
  assertCta(articleCtas(invalid)[0], defaultHref)
  assert.match(invalid, /<div class="-mx-4 mt-8 lg:hidden"[^>]*><img\b[^>]*src="\/banner-mobile\.webp"/)
  assert.doesNotMatch(invalid, /href="javascript:/i)

  for (const [slug, published, updated] of [
    ['baru-terbit', '1 Januari 2025'],
    ['edit-hari-sama', '2 Januari 2025'],
    ['edit-hari-berikutnya', '1 Januari 2025', '2 Januari 2025'],
  ]) {
    const hero = (await read(slug)).match(/<section aria-labelledby="article-detail-title"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? ''
    assert.match(hero, new RegExp(`Diterbitkan[\\s\\S]*?${published}`), slug)
    if (updated) assert.match(hero, new RegExp(`Terakhir Diperbarui[\\s\\S]*?${updated}[\\s\\S]*?Diterbitkan`), slug)
    else assert.doesNotMatch(hero, /Terakhir Diperbarui/, slug)
  }

  const secondHtml = await read('kedua')
  assert.doesNotMatch(secondHtml, /<img[^>]*alt="Foto profil Baariq Ayumi"/)
  const second = section(secondHtml)
  assert.match(second, /Pertanyaan kedua\?/)
  assert.match(second, /id="article-faq-answer-0" aria-hidden="false"/)
  assert.doesNotMatch(second, /Pertanyaan pertama\?/)
  for (const slug of ['tanpa-deskripsi', 'deskripsi-kosong']) {
    const result = await read(slug)
    const faq = section(result)
    assert.match(faq, /<h2\b[^>]*>Pengantar kedua<\/h2>/)
    assert.match(faq, /Pertanyaan kedua\?/)
    assert.deepEqual([...faq.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)].map(match => match[1]), ['Jawaban kedua.'])
    assert.equal([...faq.matchAll(/<h3\b/g)].length, 1) // Only the question heading.
    assert.doesNotMatch(result, /"@type":"FAQPage"/)
  }
  for (const slug of ['nonaktif', 'legacy', 'kosong', 'malformed']) {
    const result = await read(slug)
    assert.ok(result.includes('Isi artikel tetap tampil.'))
    assert.equal(section(result), undefined)
    const fallback = result.match(/<section\b[^>]*id="article-mobile-quote"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? ''
    assert.match(fallback, /-mx-4 mt-8 lg:hidden/)
    assert.match(fallback, /mailto:ethcargo@hotmail\.com/)
    assert.match(fallback, /https:\/\/wa\.me\//)
    assert.doesNotMatch(result, /<img\b[^>]*src="\/banner-mobile\.webp"/)
  }
  for (const [slug, status] of [['hilang', 404], ['terjadwal', 404], ['upstream-error', 502]]) {
    const result = await read(slug, status)
    assert.equal(section(result), undefined)
    assert.doesNotMatch(result, /"@type":"BlogPosting"/)
  }

  subtitle = 'Pengantar diperbarui'
  assert.match(section(await read('pertama')), /<h2\b[^>]*>Pengantar diperbarui<\/h2>/)
  const bff = await fetch(`${origin}/api/articles/pertama`)
  assert.equal(bff.status, 200)
  assert.equal(bff.headers.get('cache-control'), 'no-store')
  const bffArticle = (await bff.json()).data
  assert.equal(bffArticle.faq.subtitle, subtitle)
  assert.ok(bffArticle.bodyHtml.includes(bodyLinks))

  await t.test('legacy author URLs redirect in one hop to canonical profiles and search', async () => {
    const get = path => fetch(origin + path, { redirect: 'manual' })
    assert.ok(html.includes('href="/artikel/author/widya-nuraini"'))
    assert.ok(html.includes(`"url":"${site}/artikel/author/widya-nuraini"`))

    for (const author of [widya, baariq]) {
      const oldPath = `/artikel/author/author-${author.id}`
      const newPath = `/artikel/author/${author.slug}`
      const previous = await get(`/artikel/author/previous-${author.slug}`)
      assert.equal(previous.status, 301)
      assert.equal(previous.headers.get('location'), newPath)
      const alias = await get(oldPath)
      assert.equal(alias.status, 301)
      assert.equal(alias.headers.get('location'), newPath)

      const profile = await get(alias.headers.get('location'))
      assert.equal(profile.status, 200)
      const profileHtml = await profile.text()
      assert.match(profileHtml, new RegExp(`id="author-name"[^>]*>${author.name}</h1>`))
      const avatar = profileHtml.match(/<img\b[^>]*alt="Foto profil [^"]+"[^>]*>/)?.[0]
      if (author.avatarUrl) assert.ok(avatar?.includes(`src="${author.avatarUrl}"`))
      else assert.equal(avatar, undefined)
      assert.deepEqual([...profileHtml.matchAll(/rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [site + newPath])

      const searchAlias = await get(`${oldPath}/search?q=artikel%20uji&topic=impor`)
      assert.equal(searchAlias.status, 301)
      const searchLocation = searchAlias.headers.get('location')
      const searchUrl = new URL(searchLocation, origin)
      assert.equal(searchUrl.pathname, `${newPath}/search`)
      assert.equal(searchUrl.searchParams.get('q'), 'artikel uji')
      assert.equal(searchUrl.searchParams.get('topic'), 'impor')
      const search = await get(searchLocation)
      assert.equal(search.status, 200)
      assert.match(await search.text(), /name="robots" content="noindex, follow"/)
    }

    assert.equal((await get('/artikel/author/author-00000000-0000-4000-8000-000000000000')).status, 404)
    assert.equal((await get('/artikel/author/resolver-failure')).status, 502)
  })

  await t.test('global sidebar CTA BFF and SSR distinguish fallback, links, and read failures', async () => {
    const bff = () => fetch(`${origin}/api/article-sidebar-cta?upstream=https://ignored.test`, { headers: { Authorization: 'Bearer not-forwarded', Cookie: 'fixture=not-forwarded' } })
    const sidebar = html => html.match(/<aside\b[^>]*lg:sticky[^>]*>[\s\S]*?<\/aside>/)?.[0]
    const img = html => sidebar(html)?.match(/<img\b[^>]*>/)?.[0]
    const metadata = html => html.match(/<(?:title|meta\b[^>]*(?:og:image|description)|link\b[^>]*canonical|script\b[^>]*application\/ld\+json)[\s\S]*?(?:<\/title>|<\/script>|(?<!=)>)/g)
    const before = ctaRequests.length
    const empty = await bff()
    assert.equal(empty.status, 200)
    assert.equal(empty.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await empty.json(), ctaResponse)
    const original = await read('pertama')
    assert.match(img(original), /src="[^\"]*article-cta[^\"]*\.webp"/)
    assert.match(img(original), /alt="Impor dari China diurus satu pintu bersama ETH Cargo" width="1240" height="1920" loading="lazy" decoding="async"/)
    assert.doesNotMatch(sidebar(original), /<a\b[^>]*>\s*<img/)
    assert.equal(ctaRequests.length, before + 2)

    const settings = {
      key: 'ARTICLE_SIDEBAR_CTA', image: { id: 'sidebar', kind: 'BANNER_ILLUSTRATION', url: `${origin}/favicon-eth.png`, mimeType: 'image/png', sizeBytes: 124, width: 512, height: 512 },
      imageAlt: 'Pengaturan & gambar', linkUrl: null, openInNewTab: false, updatedAt: '2026-12-24T12:00:00.000Z',
    }
    for (const [linkUrl, openInNewTab] of [[null, false], ['/layanan?from=cta#kontak', false], ['https://wa.me/62123?text=Halo%20ETH', true]]) {
      ctaResponse = { request_id: 'cta-fixture', data: { ...settings, linkUrl, openInNewTab } }
      const html = await read('pertama')
      const image = img(html)
      assert.ok(image?.includes(`src="${settings.image.url}" alt="Pengaturan &amp; gambar" width="512" height="512"`))
      assert.match(image, /lg:max-h-\[calc\(100dvh-300px\)\] lg:w-auto lg:max-w-full/)
      const anchor = sidebar(html).match(/(<a\b[^>]*>)<img/)?.[1]
      if (!linkUrl) assert.equal(anchor, undefined)
      else {
        assert.ok(anchor?.includes(`href="${linkUrl}"`))
        assert.match(anchor, /target="_blank" rel="noopener noreferrer"/)
      }
      assert.deepEqual(metadata(html), metadata(original))
    }

    ctaResponse = { request_id: 'cta-fixture', data: { ...settings, linkUrl: 'javascript:alert(1)' } }
    for (const status of [200, 404, 503, 'disconnect']) {
      ctaStatus = status
      const response = await bff()
      assert.equal(response.status, status === 'disconnect' ? 502 : status)
      if (status === 200) assert.deepEqual(await response.json(), ctaResponse)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      const html = await read('pertama')
      assert.match(sidebar(html), /Daftar isi/)
      assert.equal(img(html), undefined)
      assert.deepEqual(metadata(html), metadata(original))
    }
    const errorsBefore = ctaRequests.length
    await read('hilang', 404)
    await read('upstream-error', 502)
    assert.equal(ctaRequests.length, errorsBefore)
    assert.ok(ctaRequests.every(request => request.url === '/article-sidebar-cta' && !request.auth && !request.cookie))
  })
})
