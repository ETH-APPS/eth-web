import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import type { AddressInfo } from 'node:net'
import axios from 'axios'
import { getArticleCatalog } from '../app/services/api/articles.ts'
import { prepareArticleContent } from '../app/utils/articlePresentation.ts'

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
