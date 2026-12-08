import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { startWeb } from './rmb-rate-fixture.mjs'

export const site = 'https://glossary-fixture.test'
export const target = { id: 'article-id', title: 'Panduan Sea Freight', slug: 'panduan-sea-freight' }
export const entry = (id, keyword, letter, article = null) => ({ id, keyword, letter, article })
export const catalog = [
  entry('other', '#1 <b>cargo</b>', '#'),
  entry('b', 'Biaya Sea Freight', 'B'),
  entry('cbm', 'CBM', 'C'),
  ...Array.from({ length: 25 }, (_, i) => entry(`c${i + 1}`, `Contoh ${String(i + 1).padStart(2, '0')}`, 'C')),
  entry('deep', 'Cara Menghitung Sea Freight', 'C', target),
  entry('very-long', `Cargo${'panjang'.repeat(24)}`, 'C'),
  entry('s', 'Sea Freight', 'S', target),
  entry('encoded', 'Z — Encoded target', 'Z', { ...target, slug: 'spasi & %' }),
]

export function startGlossaryWeb(backendOrigin, active = true) {
  return startWeb(backendOrigin, { NUXT_PUBLIC_SITE_URL: site, NUXT_PUBLIC_GLOSSARY_ENABLED: active ? 'true' : 'false' })
}

export async function startGlossaryFixture() {
  const state = { entries: structuredClone(catalog), mode: 200, wait: 0, reads: [] }
  const cover = { id: 'cover', url: '/favicon-eth.png', width: 512, height: 512 }
  const articles = { items: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } }
  const api = createServer(async (req, res) => {
    const send = (data, status = 200) => res.writeHead(status, { 'content-type': 'application/json' })
      .end(JSON.stringify({ request_id: 'fixture-glossary', data }))
    const path = new URL(req.url, 'http://fixture.test').pathname
    if (path === '/glossary') {
      state.reads.push(req.url)
      if (state.wait) await delay(state.wait)
      if (state.mode === 'disconnect') return req.socket.destroy()
      return send(state.entries, state.mode)
    }
    if (path === '/article-homepage') return send({ featured: [], popular: [], categories: [], allArticles: articles })
    if (path === '/articles') return send(articles)
    if (path === `/articles/${target.slug}`) return send({
      ...target, metaDescription: 'Ringkasan fixture', cover, coverImageAlt: 'Sampul fixture', tags: [], keyPoints: [],
      publishedAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-02T00:00:00Z',
      category: { id: 'logistik', slug: 'logistik', name: 'Logistik' },
      author: { id: 'author', name: 'Penulis Uji', slug: 'penulis', jobTitle: 'Editor', bio: '', linkedinUrl: '' },
      seoTitle: '', seoDescription: '', seoKeywords: [], bodyHtml: '<p>Isi artikel tujuan.</p>',
      banner: { id: 'banner', title: 'Banner', description: 'Deskripsi banner', image: cover },
    })
    return send(null, 404)
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  return {
    state,
    backendOrigin: `http://127.0.0.1:${api.address().port}`,
    stop: () => { api.closeAllConnections(); return new Promise(resolve => api.close(resolve)) },
  }
}