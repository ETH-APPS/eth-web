import { setTimeout as delay } from 'node:timers/promises'
import { startProfileFixture } from './profile-fixture.mjs'

export { fixtureEmail, fixturePassword } from './profile-fixture.mjs'

export const updatedAt = '2027-01-01T10:00:00.000Z'
const category = { id: 'cat', name: 'Logistik', slug: 'logistik' }
const article = {
  id: 'article', kind: 'ARTICLE', status: 'PUBLISHED', title: 'Panduan penulis lain', slug: 'panduan-lintas-tim',
  metaDescription: 'Ringkasan panduan pengiriman.', cover: { url: '/logo.png', id: 'cover', kind: 'ARTICLE_COVER', mimeType: 'image/png', width: 88, height: 56, sizeBytes: 123 },
  coverImageAlt: 'Sampul panduan', category, author: { id: 'other', name: 'Penulis Asli' }, publishedAt: updatedAt, updatedAt,
  hasRevisionDraft: true, canEdit: true, canDelete: true, publicPath: '/artikel/panduan-lintas-tim',
}

export async function startDashboardFixture() {
  const articles = [
    article,
    { ...article, id: 'scheduled', status: 'SCHEDULED', title: 'Artikel terjadwal', publishedAt: '2027-01-03T10:00:00.000Z', publicPath: null, hasRevisionDraft: false, cover: { ...article.cover, url: '/missing-cover.png' } },
    { ...article, id: 'draft', kind: 'DRAFT', status: 'DRAFT', title: null, slug: null, metaDescription: null, cover: null, category: null, publishedAt: null, hasRevisionDraft: false, publicPath: null },
  ]
  const categories = [category]
  const tags = Array.from({ length: 10 }, (_, i) => ({ id: `tag-${i}`, name: `Topik ${i + 1}`, slug: `topik-${i + 1}` }))
  const scenario = { failure: 0, delay: 0, empty: false, glossaryConflict: true }
  const reads = []
  const deletes = []
  const pageOf = (items, page, limit) => ({ items: items.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: items.length, totalPages: Math.ceil(items.length / limit) } })
  const preview = (items, limit) => ({ items: items.slice(0, limit), total: items.length, remaining: Math.max(0, items.length - limit) })
  const toChange = (item, resourceType, changeType) => ({ id: `${resourceType}:${item.id}`, resourceId: item.id, resourceType, changeType, title: item.title ?? item.name ?? null, occurredAt: updatedAt, canEdit: true })
  const fixture = await startProfileFixture({ async handleCmsRequest({ req, route, raw, send, fail, res }) {
    const [method, url] = route.split(' ')
    const { pathname, searchParams } = new URL(url, 'http://fixture')
    if (method === 'GET' && ['/cms/dashboard', '/cms/dashboard/articles', '/cms/dashboard/changes'].includes(pathname)) {
      reads.push({ route, bearer: req.headers.authorization })
      if (scenario.delay) await delay(scenario.delay)
      if (scenario.failure === -1) { req.socket.destroy(); return true }
      if (scenario.failure) { fail(scenario.failure, 'FIXTURE_FAILURE'); return true }
      const keys = pathname === '/cms/dashboard' ? ['recentArticlesLimit', 'categoriesLimit', 'tagsLimit', 'changesLimit'] : ['page', 'limit']
      if ([...searchParams].some(([key, value]) => !keys.includes(key) || searchParams.getAll(key).length !== 1 || !/^[1-9]\d*$/.test(value))) {
        fail(400, 'VALIDATION_ERROR'); return true
      }
      const get = (key, fallback) => Number(searchParams.get(key) ?? fallback)
      const visible = scenario.empty ? [] : articles
      const visibleCategories = scenario.empty ? [] : categories.map(item => ({ ...item, articleCount: visible.filter(a => a.category?.id === item.id).length }))
      const visibleTags = scenario.empty ? [] : tags
      const changes = [
        ...visible.map(item => toChange(item, item.kind, item.kind === 'DRAFT' ? 'SAVED' : item.status === 'PUBLISHED' ? 'PUBLISHED' : 'CREATED')),
        ...visibleCategories.map(item => toChange(item, 'CATEGORY', 'CREATED')),
        ...visibleTags.map(item => toChange(item, 'TAG', 'CREATED')),
      ]
      if (pathname.endsWith('/articles')) send(200, pageOf(visible, get('page', 1), get('limit', 12)))
      else if (pathname.endsWith('/changes')) send(200, { mode: 'LATEST_STATE', ...pageOf(changes, get('page', 1), get('limit', 12)) })
      else send(200, {
        asOf: '2027-01-02T05:00:00.000Z', scope: 'ALL_AUTHORS',
        totals: { articles: visible.length, banners: scenario.empty ? 0 : 1, categories: visibleCategories.length, tags: visibleTags.length },
        articleStatuses: { published: visible.filter(item => item.status === 'PUBLISHED').length, scheduled: visible.filter(item => item.status === 'SCHEDULED').length, drafts: visible.filter(item => item.kind === 'DRAFT').length, revisionDrafts: visible.filter(item => item.hasRevisionDraft).length },
        recentArticles: pageOf(visible, 1, get('recentArticlesLimit', 5)),
        categories: preview(visibleCategories, get('categoriesLimit', 5)), tags: preview(visibleTags, get('tagsLimit', 7)),
        recentChanges: { mode: 'LATEST_STATE', ...pageOf(changes, 1, get('changesLimit', 5)) },
      })
      return true
    }
    if (method === 'DELETE' && /^\/cms\/(articles|article-drafts)\//.test(pathname)) {
      deletes.push(route)
      const index = articles.findIndex(item => pathname === `/cms/${item.kind === 'DRAFT' ? 'article-drafts' : 'articles'}/${item.id}`)
      if (index < 0) fail(404, 'NOT_FOUND')
      else if (articles[index].id === 'article' && scenario.glossaryConflict) fail(409, 'ARTICLE_USED_BY_GLOSSARY')
      else { articles.splice(index, 1); res.writeHead(204).end() }
      return true
    }
    if (pathname === '/cms/categories' || pathname === '/cms/tags') {
      const items = pathname.endsWith('tags') ? tags : categories
      if (method === 'GET') send(200, items)
      else if (method === 'POST') {
        const { name } = JSON.parse(raw)
        const item = { id: `new-${items.length}`, name, slug: name.toLowerCase().replaceAll(' ', '-') }
        items.push(item)
        send(201, item)
      } else return false
      return true
    }
    return false
  } })
  return { ...fixture, scenario, reads, deletes }
}