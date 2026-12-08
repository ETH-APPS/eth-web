import { randomUUID } from 'node:crypto'
import { startRmbRateFixture } from './rmb-rate-fixture.mjs'

export async function startGlossaryFixture() {
  const publishedAt = '2025-01-01T00:00:00.000Z'
  const category = { id: 'category', name: 'Impor', slug: 'impor' }
  const articles = Array.from({ length: 8 }, (_, i) => ({
    id: randomUUID(), title: `Panduan Impor ${i + 1}`, slug: `panduan-impor-${i + 1}`,
    author: { id: `author-${i}`, name: `Penulis ${i}`, slug: `penulis-${i}` },
    tags: [], category, publishedAt, updatedAt: publishedAt, status: 'PUBLISHED',
    metaDescription: 'Ringkasan fixture', cover: { id: 'cover', url: '/favicon.ico' },
  }))
  const entries = new Map()
  const requests = []
  const control = { list: 0, picker: 0, save: 0, delete: 0, delay: 0, listDelay: 0, pickerDelay: 0, pickerEmpty: false }

  function paginate(url, rows) {
    const page = Number(url.searchParams.get('page') ?? 1)
    const limit = Number(url.searchParams.get('limit') ?? 12)
    return {
      items: rows.slice((page - 1) * limit, page * limit),
      pagination: { page, limit, total: rows.length, totalPages: Math.ceil(rows.length / limit) },
    }
  }

  function add(keyword, article = articles[0], id = randomUUID()) {
    const entry = { id, keyword, letter: keyword[0].toUpperCase(), article: article && { id: article.id, title: article.title, slug: article.slug } }
    entries.set(id, entry)
    return entry
  }

  const fixture = await startRmbRateFixture({
    handlePublicRequest({ req, send }) {
      const url = new URL(req.url, 'http://localhost')
      if (req.method !== 'GET' || url.pathname !== '/articles') return false
      requests.push({ method: req.method, path: req.url, authorization: req.headers.authorization })
      const q = (url.searchParams.get('q') ?? '').toLowerCase()
      const respond = () => {
        if (control.picker) send(control.picker, { error: { code: 'UPSTREAM_FAILURE' } })
        else send(200, { data: paginate(url, control.pickerEmpty ? [] : articles.filter(article => article.title.toLowerCase().includes(q))) })
      }
      if (control.pickerDelay) setTimeout(respond, control.pickerDelay)
      else respond()
      return true
    },
    handleCmsRequest({ req, body, send, fail }) {
      const url = new URL(req.url, 'http://localhost')
      const [, , resource, id] = url.pathname.split('/')
      const method = req.method
      const ok = (data, status = 200) => send(status, { data })
      if (method === 'GET' && resource === 'categories') { ok([category]); return true }
      if (method === 'GET' && resource === 'tags') { ok([]); return true }
      if (method === 'GET' && resource === 'articles' && !id) {
        ok({ ...paginate(url, articles.slice(0, 1)), stats: { draft: 0, scheduled: 0, published: 1, categories: [] } })
        return true
      }
      if (method === 'DELETE' && resource === 'articles' && id) {
        fail(409, 'ARTICLE_USED_BY_GLOSSARY')
        return true
      }
      if (resource !== 'glossary') return false
      requests.push({ method, path: req.url, body, authorization: req.headers.authorization })
      const run = () => {
        if (method === 'GET') {
          if (control.list === 'disconnect') return req.socket.destroy()
          if (control.list) return fail(control.list, 'UPSTREAM_FAILURE')
          const q = (url.searchParams.get('q') ?? '').toLowerCase()
          const rows = [...entries.values()].map(entry => ({
            ...entry, article: entry.article && { ...entry.article, title: articles.find(article => article.id === entry.article.id).title },
          })).filter(entry => entry.keyword.toLowerCase().includes(q) || entry.article?.title.toLowerCase().includes(q))
            .sort((a, b) => a.keyword.localeCompare(b.keyword))
          return ok(paginate(url, rows))
        }
        if (id && !entries.has(id)) return fail(404, 'NOT_FOUND')
        if (method === 'DELETE') {
          if (control.delete) return fail(control.delete, 'UPSTREAM_FAILURE')
          entries.delete(id)
          return send(204)
        }
        if (control.save === 'disconnect') return req.socket.destroy()
        if (control.save === 'scheduled') return fail(400, 'VALIDATION_ERROR', { articleId: ['ARTICLE_NOT_PUBLISHED'] })
        if (method === 'PUT' && !Object.hasOwn(body, 'articleId')) return fail(400, 'VALIDATION_ERROR', { articleId: ['REQUIRED'] })
        const article = body.articleId == null ? null : articles.find(article => article.id === body.articleId)
        if (article === undefined) return fail(400, 'VALIDATION_ERROR', { articleId: ['INVALID_REFERENCE'] })
        const keyword = body.keyword.normalize('NFKC').trim().replace(/\s+/gu, ' ')
        if (!keyword || Array.from(keyword).length > 180) return fail(400, 'VALIDATION_ERROR', { keyword: ['INVALID_VALUE'] })
        if ([...entries.values()].some(entry => entry.id !== id && entry.keyword.toLowerCase() === keyword.toLowerCase()))
          return fail(409, 'GLOSSARY_KEYWORD_CONFLICT')
        return ok(add(keyword, article, id), method === 'POST' ? 201 : 200)
      }
      const delay = method === 'GET' ? control.listDelay : control.delay
      if (delay) setTimeout(run, delay)
      else run()
      return true
    },
  })
  return { ...fixture, articles, entries, requests, control, add }
}