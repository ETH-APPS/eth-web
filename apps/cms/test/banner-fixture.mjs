import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { startProfileFixture } from './profile-fixture.mjs'

export { avatarPng as bannerPng, fixtureEmail, fixturePassword } from './profile-fixture.mjs'

const image = { id: randomUUID(), url: '/logo.png', kind: 'BANNER_ILLUSTRATION', width: 32, height: 32, mimeType: 'image/png', sizeBytes: 100 }
export const defaultBanner = { id: randomUUID(), title: 'Banner default', description: 'Deskripsi default', isDefault: true, image, mobileImage: null, mobileImageAlt: null, linkUrl: null }

export async function startBannerFixture() {
  const banners = [structuredClone(defaultBanner)]
  const categories = []
  const writes = []
  const scenario = { failure: null, delay: 0, legacyRead: false }
  const fixture = await startProfileFixture({ async handleCmsRequest({ req, res, route, raw, send, fail }) {
    if (route === 'GET /cms/banners') {
      send(200, scenario.legacyRead ? banners.map(({ linkUrl, ...banner }) => banner) : banners)
      return true
    }
    if (route === 'GET /cms/categories') { send(200, categories); return true }
    if (route === 'GET /cms/tags') { send(200, []); return true }
    if (route === 'POST /cms/categories') {
      const { name } = JSON.parse(raw)
      const category = { id: randomUUID(), name, slug: name.toLowerCase().replaceAll(' ', '-') }
      categories.push(category)
      send(201, category)
      return true
    }
    const isCreate = route === 'POST /cms/banners'
    const isUpdate = route.startsWith('PUT /cms/banners/')
    if (!isCreate && !isUpdate) return false
    const contentType = req.headers['content-type']
    const parts = await new Response(raw, { headers: { 'content-type': contentType } }).formData()
    const files = {}
    for (const field of ['image', 'mobileImage']) {
      const file = parts.get(field)
      if (file) files[field] = { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) }
    }
    writes.push({ raw, contentType, route, fields: [...parts.keys()], files, alt: parts.get('mobileImageAlt'), remove: parts.get('removeMobileImage'), link: parts.get('linkUrl') })
    if (scenario.delay) await delay(scenario.delay)
    if (scenario.failure?.fields) { fail(scenario.failure.status, scenario.failure.code, scenario.failure.fields); return true }
    const banner = isCreate ? { ...defaultBanner, id: randomUUID(), isDefault: false } : banners.find(item => route.endsWith(`/${item.id}`))
    if (!banner) { fail(404, 'NOT_FOUND'); return true }
    banner.title = parts.get('title')
    banner.description = parts.get('description')
    if (parts.has('linkUrl')) banner.linkUrl = parts.get('linkUrl').trim() || null
    if (files.image) banner.image = { ...image, id: randomUUID() }
    if (files.mobileImage) banner.mobileImage = { ...image, id: randomUUID() }
    if (parts.has('mobileImageAlt')) banner.mobileImageAlt = parts.get('mobileImageAlt')
    if (parts.get('removeMobileImage') === 'true') banner.mobileImage = banner.mobileImageAlt = null
    if (isCreate) banners.push(banner)
    if (scenario.failure === 'disconnect') req.socket.destroy()
    else if (scenario.failure === 'legacy') {
      const { mobileImage, mobileImageAlt, ...legacy } = banner
      send(isCreate ? 201 : 200, legacy)
    } else if (scenario.failure === 'legacy-link') {
      const { linkUrl, ...legacy } = banner
      send(isCreate ? 201 : 200, legacy)
    } else if (scenario.failure === 'wrong-link') {
      send(isCreate ? 201 : 200, { ...banner, linkUrl: '/respons-berbeda' })
    } else if (scenario.failure === 'redirect') {
      res.writeHead(307, { location: '/redirect-target' }).end()
    } else send(isCreate ? 201 : 200, banner)
    return true
  } })
  return { ...fixture, banners, categories, writes, scenario }
}