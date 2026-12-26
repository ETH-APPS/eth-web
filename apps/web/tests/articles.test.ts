import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import type { AddressInfo } from 'node:net'
import axios from 'axios'
import { getArticle, getArticleCatalog } from '../app/services/api/articles.ts'
import { getArticleSidebarCta } from '../app/services/api/articleSidebarCta.ts'
import { prepareArticleContent } from '../app/utils/articlePresentation.ts'

test('sidebar CTA accepts only a successful explicit null or valid settings; links are unchanged', async () => {
  const media = { id: 'sidebar', kind: 'BANNER_ILLUSTRATION', url: 'https://fixture.test/sidebar.webp', mimeType: 'image/webp', sizeBytes: 2048, width: 1240, height: 1920 }
  const settings = { key: 'ARTICLE_SIDEBAR_CTA', image: media, imageAlt: 'CTA fixture', openInNewTab: false, updatedAt: '2026-12-24T12:00:00.000Z' }
  const envelope = (data: unknown) => ({ request_id: 'fixture', data })
  let response: unknown
  const signal = new AbortController().signal
  const api = axios.create({ adapter: async config => {
    assert.equal(config.url, '/article-sidebar-cta')
    assert.equal(config.signal, signal)
    return { data: response, status: 200, statusText: 'OK', headers: {}, config }
  } })
  response = envelope(null)
  assert.equal(await getArticleSidebarCta(api, signal), null)
  for (const linkUrl of [null, '/layanan?from=cta#kontak', 'https://wa.me/62123?text=Halo%20ETH']) {
    const data = { ...settings, linkUrl, openInNewTab: Boolean(linkUrl) }
    response = envelope(data)
    assert.deepEqual(await getArticleSidebarCta(api, signal), data)
  }
  for (const invalid of [
    null, {}, { data: null }, envelope(undefined), envelope({ ...settings, linkUrl: null, openInNewTab: true }),
    ...['', '//foreign.test', '/\\foreign.test', '/x\u0000', '/x y', 'https:///foreign.test', 'https://[bad', 'javascript:alert(1)', '/%xx'].map(linkUrl => envelope({ ...settings, linkUrl })),
    ...[{ url: '//foreign.test/img' }, { url: 'data:image/png;base64,x' }, { width: 0 }, { height: '1920' }].map(change => envelope({ ...settings, linkUrl: null, image: { ...media, ...change } })),
    envelope({ ...settings, linkUrl: null, imageAlt: '' }), envelope({ ...settings, linkUrl: null, updatedAt: 'invalid' }),
  ]) {
    response = invalid
    await assert.rejects(getArticleSidebarCta(api, signal), /Invalid article sidebar CTA response/)
  }
  const failure = new Error('network fixture')
  const unavailable = axios.create({ adapter: async () => { throw failure } })
  await assert.rejects(getArticleSidebarCta(unavailable), error => error === failure)
})

test('article detail preserves valid mobile media and ignores unusable or legacy media', async () => {
  const media = { id: 'mobile', kind: 'BANNER_ILLUSTRATION', url: 'https://fixture.test/banner.webp', mimeType: 'image/webp', sizeBytes: 2048, width: 480, height: 280 }
  const desktop = { ...media, id: 'desktop', url: '/desktop.webp' }
  const banner = { id: 'banner', title: 'Banner', description: 'Deskripsi', isDefault: true, image: desktop }
  const alt = 'Ilustrasi dari CMS'
  for (const [fields, expectedImage, expectedAlt] of [
    [{ mobileImage: media, mobileImageAlt: alt }, media, alt],
    [{ mobileImage: media, mobileImageAlt: null }, media, null],
    [{ mobileImage: null, mobileImageAlt: null }, null, null],
    [{}, null, null],
    ...[{ url: ' ' }, { url: 'javascript:invalid' }, { url: 'https://' }, { width: 0 }, { height: '280' }, { width: 0.5 }]
      .map(field => [{ mobileImage: { ...media, ...field }, mobileImageAlt: alt }, null, null]),
  ] as const) {
    const requests: string[] = []
    const api = axios.create({ adapter: async (config) => {
      requests.push(config.url ?? '')
      return { data: { data: { banner: { ...banner, ...fields } } }, status: 200, statusText: 'OK', headers: {}, config }
    } })
    const article = await getArticle(api, 'artikel')
    assert.deepEqual(article.banner, { ...banner, mobileImage: expectedImage, mobileImageAlt: expectedAlt, linkUrl: null })
    assert.deepEqual(requests, ['/articles/artikel'])
  }
})

test('article detail normalizes banner link without rewriting valid destinations', async () => {
  const maxLength = `/${'🛳'.repeat(2047)}`
  const legacy = Symbol('missing field')
  const cases = [
    [' HTTPS://Example.test?ref=CMS&to=%2f#kontak ', 'HTTPS://Example.test?ref=CMS&to=%2f#kontak'],
    ['http://example.test/link', 'http://example.test/link'],
    ['https://wa.me/62123?text=Halo%20ETH', 'https://wa.me/62123?text=Halo%20ETH'],
    ['/layanan?ref=banner&to=%2F#kontak', '/layanan?ref=banner&to=%2F#kontak'],
    [maxLength, maxLength],
    ...[legacy, null, '', ' ', 5, ['https://example.test'], 'javascript:alert(1)', 'data:text/html,x',
      '//elsewhere.test', '/\\elsewhere.test', '/te st', '/x\n', '/%XZ', 'https:///host', 'https://?foo',
      'https://[bad', `${maxLength}x`, `/${'a\uFE0F'.repeat(1024)}`].map(value => [value, null]),
  ]
  for (const [linkUrl, expected] of cases) {
    const api = axios.create({ adapter: async config => ({
      data: { data: { banner: linkUrl === legacy ? {} : { linkUrl } } }, status: 200, statusText: 'OK', headers: {}, config,
    }) })
    assert.equal((await getArticle(api, 'artikel')).banner.linkUrl, expected, String(linkUrl))
  }
})

test('catalog follows backend pagination and rejects an incomplete result', async (t) => {
  const requestedPages: number[] = []
  let failSecondPage = false
  const server = createServer((request, response) => {
    const url = new URL(request.url!, 'http://localhost')
    assert.equal(url.pathname, '/articles')
    assert.equal(url.searchParams.get('limit'), '100')
    const page = Number(url.searchParams.get('page'))
    requestedPages.push(page)
    response.setHeader('content-type', 'application/json')
    if (failSecondPage && page === 2) {
      response.writeHead(503).end(JSON.stringify({ error: { code: 'UNAVAILABLE' } }))
      return
    }
    const start = (page - 1) * 100
    response.end(JSON.stringify({
      request_id: 'catalog-test',
      data: {
        items: Array.from({ length: page === 1 ? 100 : 5 }, (_, index) => ({ id: String(start + index) })),
        pagination: { page, limit: 100, total: 105, totalPages: 2 },
      },
    }))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  const api = axios.create({ baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` })

  const catalog = await getArticleCatalog(api)
  assert.deepEqual(requestedPages, [1, 2])
  assert.equal(catalog.length, 105)
  assert.equal(catalog.at(-1)?.id, '104')

  requestedPages.length = 0
  failSecondPage = true
  await assert.rejects(getArticleCatalog(api), error => axios.isAxiosError(error) && error.response?.status === 503)
  assert.deepEqual(requestedPages, [1, 2])
})

test('CMS HTML produces matching TOC anchors for repeated and formatted headings', () => {
  const content = prepareArticleContent('<h2 style="text-align: center">Cargo &amp; <strong>Impor</strong></h2><p>Text</p><h3>Dokumen</h3><h2>Cargo</h2><h3>Dokumen</h3>')
  assert.deepEqual(content.toc.map(section => ({ id: section.id, title: section.title, children: section.children.map(child => child.id) })), [
    { id: 'article-section-1', title: 'Cargo & Impor', children: ['article-section-1-1'] },
    { id: 'article-section-2', title: 'Cargo', children: ['article-section-2-1'] },
  ])
  assert.match(content.bodyHtml, /<h2 id="article-section-1" style="text-align: center">/)
  assert.match(content.bodyHtml, /<h3 id="article-section-2-1">Dokumen<\/h3>/)
})
