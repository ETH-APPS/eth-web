import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { startProfileFixture } from './profile-fixture.mjs'

export { avatarPng, fixtureEmail, fixturePassword } from './profile-fixture.mjs'

export async function startSidebarCtaFixture() {
  const settings = { key: 'ARTICLE_SIDEBAR_CTA', version: 0, image: null, imageAlt: null, linkUrl: null, openInNewTab: false, updatedAt: '2026-12-24T12:00:00.000Z', updatedById: null }
  const scenario = { get: null, put: null, delay: 0 }
  const writes = []
  let origin
  const fixture = await startProfileFixture({ async handleCmsRequest({ req, res, route, raw, send, fail }) {
    if (route === 'GET /cms/article-sidebar-cta') {
      if (scenario.get === 'slow') await delay(650)
      if (scenario.get === 'malformed') send(200, { version: 0 })
      else if (scenario.get === 'redirect') res.writeHead(307, { Location: '/must-not-follow' }).end()
      else if (typeof scenario.get === 'number') fail(scenario.get, 'GET_FAILED')
      else send(200, settings)
      return true
    }
    if (route !== 'PUT /cms/article-sidebar-cta') return false
    const contentType = req.headers['content-type']
    const parts = await new Response(raw, { headers: { 'content-type': contentType } }).formData()
    const image = parts.get('image')
    const fields = Object.fromEntries([...parts].filter(([key]) => key !== 'image'))
    writes.push({ contentType, raw, fields, keys: [...parts.keys()], bytes: image && Buffer.from(await image.arrayBuffer()), token: req.headers.authorization })
    if (scenario.delay) await delay(scenario.delay)
    if (scenario.put === 'redirect') res.writeHead(307, { Location: '/must-not-follow' }).end()
    else if (scenario.put === 400) fail(400, 'VALIDATION_ERROR', { image: ['INVALID_IMAGE'], imageAlt: ['REQUIRED'], linkUrl: ['INVALID_FORMAT'] })
    else if (typeof scenario.put === 'number') fail(scenario.put, 'PUT_FAILED')
    else if (image?.size > 5 * 1024 * 1024) fail(413, 'PAYLOAD_TOO_LARGE', { image: ['MAX_SIZE'] })
    else if (fields.version !== String(settings.version)) fail(409, 'ARTICLE_SIDEBAR_CTA_VERSION_CONFLICT')
    else {
      settings.version++
      settings.imageAlt = fields.imageAlt
      if (Object.hasOwn(fields, 'linkUrl')) settings.linkUrl = fields.linkUrl || null
      settings.openInNewTab = Boolean(settings.linkUrl) && fields.openInNewTab === 'true'
      settings.updatedById = 'fixture-editor'
      if (image) settings.image = { id: randomUUID(), kind: 'BANNER_ILLUSTRATION', url: `${origin}/logo.png?sidebar=${settings.version}`, mimeType: image.type, sizeBytes: image.size, width: 145, height: 44 }
      if (scenario.put === 'disconnect') req.socket.destroy()
      else if (scenario.put === 'malformed') send(200, { version: settings.version })
      else send(200, settings)
    }
    return true
  } })
  origin = fixture.origin
  return { ...fixture, settings, scenario, writes }
}