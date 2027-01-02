// Run after building CMS: CHROME_BIN=/absolute/path/to/chrome node test/article-revision-browser.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fixtureEmail, fixturePassword, startRmbRateFixture } from './rmb-rate-fixture.mjs'

const chromeBin = process.env.CHROME_BIN
if (!chromeBin) throw new Error('Set CHROME_BIN to Chrome/Chromium')
const articleId = '11111111-1111-4111-8111-111111111111'
const draftId = '22222222-2222-4222-8222-222222222222'
const slug = 'panduan-impor'
const publishedAt = '2025-01-02T03:04:05.000Z'
const draftPath = `/cms/article-drafts/${draftId}`
const revisionPath = `/cms/articles/${articleId}/draft`
const category = { id: 'category', name: 'Impor', slug: 'impor' }
const otherCategory = { id: 'other-category', name: 'Ekspor', slug: 'ekspor' }
const cover = { id: 'cover', url: '/favicon.ico', kind: 'ARTICLE_COVER', width: 640, height: 360, mimeType: 'image/png', sizeBytes: 1000 }
const banner = { id: 'banner', title: 'Kontak', description: 'Hubungi kami', image: cover, isDefault: true }
const faq = { subtitle: 'Tentang impor', items: [{ question: 'Apa itu impor?', answerHtml: '<p>Barang dari luar negeri.</p>' }] }
const original = {
  id: articleId, slug, title: 'Panduan impor', metaDescription: 'Panduan lengkap untuk impor.',
  seoTitle: null, seoDescription: null, seoKeywords: [], cover, coverImageAlt: 'Sampul artikel',
  category, tags: [], banner, faq, keyPoints: ['Siapkan dokumen.'],
  bodyHtml: '<p>Isi publik awal.</p>', publishedAt, updatedAt: publishedAt,
}
let live = structuredClone(original)
let draft
let standaloneDraft
let scheduled
const newArticles = new Map()
const newArticleRequests = []
let createFailure = 0
let detailFailure = false
let respondToSchedule
const writes = []
const slugWrites = []
const snapshot = article => ({
  title: article.title, slug: article.slug, metaDescription: article.metaDescription,
  seoTitle: article.seoTitle, seoDescription: article.seoDescription, seoKeywords: article.seoKeywords,
  coverMediaId: cover.id, coverImageAlt: article.coverImageAlt, bodyHtml: article.bodyHtml, faq: article.faq,
  keyPoints: article.keyPoints, categoryId: category.id, tagIds: [], bannerId: banner.id,
})
const makeDraft = (payload, version = 1) => ({
  id: draftId, articleId, title: payload.title, payload, version, createdAt: publishedAt, updatedAt: publishedAt,
})

const articleAuthor = user => ({ id: user.id, name: 'Editor Fixture', slug: 'editor', jobTitle: 'Editor', bio: '', linkedinUrl: '' })
const fixture = await startRmbRateFixture({
  handlePublicRequest({ req, send, user }) {
    if (req.method !== 'GET') return false
    const article = req.url === `/articles/${slug}` ? live : [...newArticles.values()].find(article => article.status === 'PUBLISHED' && req.url === `/articles/${article.slug}`)
    if (!article) return false
    send(200, { data: { ...article, author: articleAuthor(user) } })
    return true
  },
  handleCmsRequest,
})

function handleCmsRequest({ req, body, send, fail, user }) {
  const path = req.url.split('?')[0]
  const method = req.method
  const author = articleAuthor(user)
  const ok = data => { send(200, { data }); return true }
  const reject = (status, code) => { fail(status, code); return true }
  const newArticleId = path.startsWith('/cms/articles/') ? path.split('/')[3] : ''
  const newArticle = newArticles.get(newArticleId)
  if (method === 'GET') {
    if (newArticle) return detailFailure ? reject(503, 'DETAIL_UNAVAILABLE') : ok(newArticle)
    if (path === `/cms/articles/${articleId}`) return ok(scheduled ? { ...scheduled, author, status: 'SCHEDULED' } : { ...live, author, status: 'PUBLISHED' })
    if (path === '/cms/article-drafts') return ok(draft ? [{ ...draft, payload: undefined }] : [])
    if (path === draftPath) {
      const current = standaloneDraft ?? draft
      return current ? ok({ ...current, payload: current === standaloneDraft ? current.payload : { ...current.payload, cover, category, banner } }) : reject(404, 'NOT_FOUND')
    }
    if (path === '/cms/categories') return ok([category])
    if (path === '/cms/tags') return ok([])
    if (path === '/cms/banners') return ok([banner])
    if (path === '/cms/articles') return ok({
      items: [
        ...(draft ? [{ ...draft, slug, status: 'DRAFT', publishedAt: null, cover, category, banner, tags: [], author }] : []),
        { ...live, author, status: 'PUBLISHED' },
        ...newArticles.values(),
      ],
      pagination: { page: 1, limit: 12, total: (draft ? 2 : 1) + newArticles.size, totalPages: 1 },
      stats: { draft: draft ? 1 : 0, published: 1 + [...newArticles.values()].filter(article => article.status === 'PUBLISHED').length, scheduled: [...newArticles.values()].filter(article => article.status === 'SCHEDULED').length, categories: [category] },
    })
    return false
  }
  if (!path.startsWith('/cms/article')) return false
  writes.push(`${method} ${path}`)
  const persistNew = (payload, scheduledAt) => {
    newArticleRequests.push({ method, path, scheduledAt, payload })
    const respond = () => {
      if (createFailure === 400) return reject(400, 'FIXTURE_VALIDATION_ERROR')
      const id = `33333333-3333-4333-8333-${String(newArticleRequests.length).padStart(12, '0')}`
      const article = { ...original, ...payload, id, author, publishedAt: scheduledAt ?? publishedAt, status: scheduledAt ? 'SCHEDULED' : 'PUBLISHED' }
      newArticles.set(id, article)
      if (createFailure) return reject(createFailure, 'FIXTURE_SAVE_UNCERTAIN')
      if (path === `${draftPath}/publish`) standaloneDraft = undefined
      return ok(article)
    }
    if (scheduledAt) respondToSchedule = respond
    else respond()
    return true
  }
  if (method === 'POST' && path === '/cms/articles/assets') return ok(cover)
  if (method === 'POST' && path === '/cms/articles') return persistNew(body, body.scheduledAt)
  if (method === 'PUT' && newArticle) {
    const updated = { ...newArticle, ...body, publishedAt: body.scheduledAt ?? newArticle.publishedAt }
    newArticles.set(newArticleId, updated)
    return ok(updated)
  }
  if (method === 'DELETE' && newArticle) {
    newArticles.delete(newArticleId)
    send(204)
    return true
  }
  if (method === 'POST' && path === '/cms/article-drafts') {
    slugWrites.push([method, path, body.slug])
    standaloneDraft = { ...makeDraft(body), articleId: null }
    return ok(standaloneDraft)
  }
  if (method === 'PUT' && path === `/cms/articles/${articleId}` && scheduled) {
    slugWrites.push([method, path, body.slug])
    scheduled = { ...scheduled, ...body }
    return ok({ ...scheduled, author })
  }
  if (method === 'POST' && path === revisionPath) return ok(draft ??= makeDraft(snapshot(live)))
  if (method === 'PUT' && path === draftPath) {
    if (standaloneDraft) {
      const { version, ...payload } = body
      if (version !== standaloneDraft.version) return reject(409, 'ARTICLE_DRAFT_VERSION_CONFLICT')
      slugWrites.push([method, path, body.slug])
      standaloneDraft = { ...makeDraft(payload, version + 1), articleId: null }
      return ok(standaloneDraft)
    }
    if (!draft || body.version !== draft.version) return reject(409, 'ARTICLE_DRAFT_VERSION_CONFLICT')
    const { version, ...payload } = body
    draft = makeDraft(payload, version + 1)
    return ok(draft)
  }
  if (method === 'POST' && path === `${draftPath}/publish`) {
    if (standaloneDraft) {
      if (body.version !== standaloneDraft.version) return reject(409, 'ARTICLE_DRAFT_VERSION_CONFLICT')
      return persistNew(standaloneDraft.payload, body.scheduledAt)
    }
    if (!draft || body.version !== draft.version) return reject(409, 'ARTICLE_DRAFT_VERSION_CONFLICT')
    if (body.scheduledAt !== undefined) return reject(400, 'VALIDATION_ERROR')
    const { title, bodyHtml, faq, coverImageAlt } = draft.payload
    live = { ...live, title, bodyHtml, faq, coverImageAlt, updatedAt: '2025-01-03T03:04:05.000Z' }
    draft = undefined
    return ok({ ...live, author })
  }
  return reject(500, 'UNEXPECTED_WRITE')
}

const profile = await mkdtemp(join(tmpdir(), 'cms-revision-chrome-'))
const artifacts = process.env.ARTICLE_REVISION_ARTIFACTS ?? join(tmpdir(), 'cms-article-revision-artifacts')
const chrome = spawn(chromeBin, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let ws

try {
  const devTools = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chrome did not start')), 10_000)
    chrome.once('error', error => { clearTimeout(timeout); reject(error) })
    chrome.stderr.on('data', chunk => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) { clearTimeout(timeout); resolve(`http://${new URL(match[1]).host}`) }
    })
  })
  const [target] = (await (await fetch(`${devTools}/json/list`)).json()).filter(t => t.type === 'page')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await once(ws, 'open')
  let seq = 0
  const pending = new Map()
  const confirms = []
  let accept = true
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    } else if (message.method === 'Page.javascriptDialogOpening') {
      confirms.push(message.params.message)
      void c('Page.handleJavaScriptDialog', { accept })
    }
  }
  function c(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, message => message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result))
      ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async function js(expression) {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) throw new Error(`Browser expression failed: ${expression}: ${result.exceptionDetails.exception?.description}`)
    return result.result.value
  }
  async function wait(expression) {
    for (let i = 0; i < 150; i++) {
      if (await js(expression).catch(() => false)) return
      await delay(40)
    }
    const page = await js('({ path: location.pathname, alerts: [...document.querySelectorAll(\'[role="alert"], [data-sonner-toast]\')].map(e => e.innerText), errors: [...document.querySelectorAll(\'[aria-invalid="true"]\')].map(e => e.id) })')
    throw new Error(`Browser condition timed out: ${expression}\n${JSON.stringify({ page, writes })}`)
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const visible = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.getClientRects().length)`
  const click = selector => js(`${visible(selector)}.click()`)
  const fill = (selector, text) => js(`{ const input = ${q(selector)}; input.value = ${JSON.stringify(text)}; input.dispatchEvent(new Event('input', { bubbles: true })); }`)
  const title = '#article-title'
  const bodyEditor = '[aria-label="Isi artikel"][contenteditable]'
  const linkDialog = 'dialog[aria-labelledby="body-link-title"][open]'
  const editor = value => wait(`${q(title)}?.value === ${JSON.stringify(value)} && !!${q('[aria-label="Isi artikel"][contenteditable]')}`)
  const byText = text => js(`[...document.querySelectorAll('button')].find(e => e.textContent.trim() === ${JSON.stringify(text)}).click()`)
  const openBodyLink = async () => {
    await js(`${q(bodyEditor)}.editor.chain().focus().setTextSelection(2).run()`)
    await byText('Link')
    await wait(`!!${q(linkDialog)}`)
    const tokens = await js(`${q(bodyEditor)}.editor.getAttributes('link').rel.split(' ')`)
    for (const token of ['noopener', 'noreferrer', 'nofollow', 'sponsored'])
      assert.deepEqual(await js(`(() => { const input = ${q('#body-link-' + token)}; return [input.checked, input.disabled] })()`), [tokens.includes(token), false])
  }
  const home = 'header a[href="/dashboard"], a[aria-label="ETH Cargo CMS, halaman ringkasan"]'
  const articleNav = '#cms-sidebar a[href="/articles"]'
  const edit = `a[href="/articles/${articleId}/edit?revision=1"]`
  const existing = `a[href="/articles/${draftId}/edit?draft=1"]`
  const list = count => wait(`location.pathname === '/articles' && !!${visible(edit)} && [...document.querySelectorAll('[aria-label="Ringkasan artikel"] > div')].some(d => d.firstElementChild.textContent === 'Draft' && d.lastElementChild.textContent.trim() === '${count}')`)
  const publicArticle = async () => {
    const response = await fetch(`${fixture.origin}/api/articles/${slug}`)
    assert.equal(response.status, 200)
    const { data } = await response.json()
    const { author: _author, ...article } = data
    return article
  }
  const setViewport = (width, height) => c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await c('Page.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  await setViewport(1440, 900)
  await c('Page.navigate', { url: `${fixture.origin}/login` })
  await wait(`!!${q('#email')}`)
  await fill('#email', fixtureEmail)
  await fill('#password', fixturePassword)
  await byText('Masuk')
  await wait(`location.pathname === '/dashboard' && !!${visible(articleNav)}`)
  await click(articleNav)
  await list(0)
  assert.equal(draft, undefined)
  const initialPublic = await publicArticle()

  // Regression: clean entry and clean exit must both leave the DB count at zero.
  await click(edit)
  await editor(original.title)
  assert.equal(draft, undefined)
  assert.deepEqual(writes, [])
  await click(home)
  await wait(`location.pathname === '/dashboard'`)
  assert.deepEqual(confirms, [])
  await click(articleNav)
  await list(0)
  assert.equal(draft, undefined)

  await click(edit)
  await editor(original.title)
  await fill('#article-cover-alt', 'Alt lokal yang dibuang')
  accept = false
  await click(home)
  await wait(`${q('#article-cover-alt')}?.value === 'Alt lokal yang dibuang'`)
  assert.equal(confirms.length, 1)
  assert.match(confirms[0], /belum disimpan/)
  assert.equal(draft, undefined)
  accept = true
  await click(home)
  await wait(`location.pathname === '/dashboard'`)
  assert.equal(confirms.length, 2)
  await click(articleNav)
  await list(0)
  assert.deepEqual(writes, [])

  await click(edit)
  await editor(original.title)
  assert.equal(await js(`${q('#article-cover-alt')}.value`), original.coverImageAlt)
  await fill(title, 'Draft revisi tersimpan')
  await fill('#faq-subtitle', 'FAQ revisi tersimpan')
  const faqAnswer = '.faq-prose[contenteditable="true"]'
  await wait(`!!${q(faqAnswer)}`)
  await js(`(() => {
    const editor = ${q(faqAnswer)}
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/html', '<p><span style="font-weight:700;color:red">Tebal</span> <i>Miring</i> <a href="/panduan" class="source-link">Panduan</a></p><ol start="3"><li>Langkah pertama</li></ol><img alt="Gambar sumber">')
    clipboardData.setData('text/plain', 'Teks tanpa format')
    editor.editor.commands.selectAll()
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })()`)
  const pastedAnswer = '<p><strong>Tebal</strong> <em>Miring</em> <a href="/panduan">Panduan</a></p><ol><li><p>Langkah pertama</p></li></ol><p></p>'
  assert.equal(await js(`${q(faqAnswer)}.editor.getHTML()`), pastedAnswer)
  await js(`${q(bodyEditor)}.editor.chain().setContent('<p>Referensi pilihan</p><p><a href="/biasa">Referensi biasa</a></p>').setTextSelection({ from: 1, to: 18 }).run()`)
  await byText('Link')
  await wait(`!!${q(linkDialog)}`)
  assert.equal(await js(`${q('#body-link-sponsored')}.checked`), false)
  assert.equal(await js(`${q('#body-link-nofollow')}.checked`), false)
  assert.equal(await js(`${q('#body-link-noreferrer')}.checked`), true)
  assert.equal(await js(`${q('#body-link-noopener')}.checked`), true)
  await fill('#body-link-url', 'https://example.test/paid')
  await click('#body-link-sponsored')
  await click(`${linkDialog} button[type="submit"]`)
  assert.match(await js(`${q(bodyEditor)}.editor.getHTML()`), /rel="noopener noreferrer sponsored"/)
  await openBodyLink()
  assert.equal(await js(`${q('#body-link-sponsored')}.checked`), true)
  await click('#body-link-nofollow')
  await click(`${linkDialog} button[type="submit"]`)
  await openBodyLink()
  await click('#body-link-sponsored')
  await click(`${linkDialog} button[type="submit"]`)
  assert.match(await js(`${q(bodyEditor)}.editor.getHTML()`), /rel="noopener noreferrer nofollow"/)
  assert.doesNotMatch(await js(`${q(bodyEditor)}.editor.getHTML()`), /sponsored/)
  await openBodyLink()
  await click('#body-link-sponsored')
  await click(`${linkDialog} button[type="submit"]`)
  // Every checkbox is independent, including clearing the entire rel attribute.
  const relTokens = ['noopener', 'noreferrer', 'nofollow', 'sponsored']
  for (let mask = 0; mask < 16; mask++) {
    await openBodyLink()
    for (const [bit, token] of relTokens.entries()) {
      const checked = Boolean(mask & (1 << bit))
      if (await js(`${q('#body-link-' + token)}.checked`) !== checked)
        await click('#body-link-' + token)
    }
    await click(`${linkDialog} button[type="submit"]`)
    assert.equal(await js(`${q(bodyEditor + ' a')}.getAttribute('rel')`), relTokens.filter((_token, bit) => mask & (1 << bit)).join(' '))
  }
  await openBodyLink()
  await click('#body-link-noopener')
  await click('#body-link-noreferrer')
  await click('#body-link-nofollow')
  await click(`${linkDialog} button[type="submit"]`)
  const linkedBody = await js(`${q(bodyEditor)}.editor.getHTML()`)
  assert.deepEqual(await js(`Array.from(${q(bodyEditor)}.querySelectorAll('a'), a => [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')])`), [
    ['https://example.test/paid', '_blank', 'sponsored'],
    ['/biasa', '_blank', 'noopener noreferrer'],
  ])
  await byText('Simpan sebagai draft')
  await list(1)
  assert.deepEqual(writes, [`POST ${revisionPath}`, `PUT ${draftPath}`])
  const saved = structuredClone(draft)
  assert.equal(saved.version, 2)
  assert.equal(saved.payload.faq.subtitle, 'FAQ revisi tersimpan')
  assert.equal(saved.payload.faq.items[0].answerHtml, pastedAnswer)
  assert.equal(saved.payload.bodyHtml, linkedBody)
  assert.deepEqual(await publicArticle(), initialPublic)

  await click(existing)
  await editor(saved.title)
  await wait(`${q(faqAnswer)}?.editor.getHTML() === ${JSON.stringify(pastedAnswer)}`)
  assert.equal(await js(`${q(bodyEditor)}.editor.getHTML()`), linkedBody)
  await openBodyLink()
  assert.equal(await js(`${q('#body-link-sponsored')}.checked`), true)
  assert.equal(await js(`${q('#body-link-nofollow')}.checked`), false)
  assert.equal(await js(`${q('#body-link-noopener')}.checked`), false)
  assert.equal(await js(`${q('#body-link-noreferrer')}.checked`), false)
  await click(`${linkDialog} button[type="button"]:nth-last-child(2)`)
  await click(home)
  await wait(`location.pathname === '/dashboard'`)
  assert.equal(confirms.length, 2, 'a clean saved draft must not prompt')
  await click(articleNav)
  await list(1)
  await click(edit)
  await editor(saved.title)
  await fill(title, 'Edit lokal draft lama')
  await click(home)
  await wait(`location.pathname === '/dashboard'`)
  assert.equal(confirms.length, 3)
  assert.deepEqual(draft, saved)
  assert.equal(writes.length, 2)
  await click(articleNav)
  await list(1)
  await click(edit)
  await editor(saved.title)
  await byText('Terbitkan revisi')
  await list(0)
  assert.equal(draft, undefined)
  assert.deepEqual(writes.slice(2), [`PUT ${draftPath}`, `POST ${draftPath}/publish`])
  const revised = await publicArticle()
  assert.equal(revised.title, saved.title)
  assert.equal(revised.faq.subtitle, saved.payload.faq.subtitle)
  assert.equal(revised.publishedAt, initialPublic.publishedAt)
  assert.equal(revised.bodyHtml, linkedBody)
  console.log('Verified draft count 0 → 0 → 0 on open/leave; saved draft 1 survives discard; publish 1 → 0 and updates public only then')

  // A draft saved by another editor after initial entry must not be overwritten.
  await click(edit)
  await editor(revised.title)
  draft = makeDraft({ ...snapshot(live), title: 'Draft dari tab lain' }, 2)
  const concurrent = structuredClone(draft)
  const before = writes.length
  await fill(title, 'Perubahan tab lokal')
  await byText('Simpan sebagai draft')
  await wait(`document.body.innerText.includes('Draft revisi sudah disimpan di tempat lain')`)
  assert.deepEqual(writes.slice(before), [`POST ${revisionPath}`])
  assert.deepEqual(draft, concurrent)
  assert.equal(await js(`${q(title)}.value`), 'Perubahan tab lokal')
  await click(home)
  await wait(`location.pathname === '/dashboard'`)
  await click(articleNav)
  await list(1)

  await mkdir(artifacts, { recursive: true })
  await writeFile(join(artifacts, 'body-links.json'), JSON.stringify({ bodyHtml: linkedBody }))
  for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
    await setViewport(width, height)
    const noOverflow = () => js('document.documentElement.scrollWidth <= innerWidth + 1')
    assert.equal(await noOverflow(), true, `list overflows at ${width}×${height}`)
    // The edit action remains keyboard accessible in the card and table variants.
    await js(`${visible(edit)}.focus()`)
    assert.equal(await js(`document.activeElement === ${visible(edit)}`), true)
    await c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await editor(concurrent.title)
    assert.equal(await noOverflow(), true, `editor overflows at ${width}×${height}`)
    assert.equal(await js(`!!${visible('[aria-label="Buka navigasi"]')}`), width < 1024)
    assert.equal(await js(`(() => { const b = ${q('button[aria-label="Terbitkan revisi"]')}; const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && r.right <= innerWidth && r.bottom <= innerHeight })()`), true)
    if (width === 390 || width === 1440) {
      await js('window.scrollTo(0, 0)')
      const { data } = await c('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(artifacts, `editor-${width}.png`), Buffer.from(data, 'base64'))
    }
    await openBodyLink()
    assert.equal(await noOverflow(), true, `link dialog overflows at ${width}×${height}`)
    assert.equal(await js(`(() => { const d = ${q(linkDialog)}; const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && d.scrollWidth <= d.clientWidth })()`), true, `link dialog does not fit ${width}×${height}`)
    assert.equal(await js(`${q('label[for="body-link-sponsored"]')}.getBoundingClientRect().height >= 44`), true)
    await js(`${q('#body-link-sponsored')}.focus()`)
    assert.equal(await js(`document.activeElement === ${q('#body-link-sponsored')}`), true)
    if (width === 390 || width === 1440) {
      const { data } = await c('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(artifacts, `link-${width}.png`), Buffer.from(data, 'base64'))
    }
    await click(`${linkDialog} button[type="button"]:nth-last-child(2)`)
    await js('history.back()')
    await list(1)
    console.log(`${width}×${height}: list/editor overflow, keyboard, navigation and publish touch target OK`)
  }
  // Publishing from a local-only editor may create a draft, but only as part of
  // the explicit publish action. Use a separate run through the list to avoid
  // depending on query cache state from the responsive checks.
  draft = undefined
  await c('Page.navigate', { url: `${fixture.origin}/articles` })
  await list(0)
  const beforePublish = writes.length
  await click(edit)
  await editor(revised.title)
  assert.equal(draft, undefined)
  assert.equal(writes.length, beforePublish)
  await fill(title, 'Revisi langsung diterbitkan')
  assert.deepEqual(await publicArticle(), revised)
  await byText('Terbitkan revisi')
  await list(0)
  assert.deepEqual(writes.slice(beforePublish), [`POST ${revisionPath}`, `PUT ${draftPath}`, `POST ${draftPath}/publish`])
  assert.equal((await publicArticle()).title, 'Revisi langsung diterbitkan')
  assert.equal(draft, undefined)
  console.log('Verified direct publish from the local editor without a separate save')

  // Category changes advance the API revision without changing updatedAt.
  // A stale local editor must not silently restore the old category on save.
  await click(edit)
  await editor(live.title)
  await fill(title, 'Revisi dari halaman lama')
  const writesBeforeCategoryChange = writes.length
  const unchangedTimestamp = live.updatedAt
  live = { ...live, category: otherCategory }
  assert.equal(live.updatedAt, unchangedTimestamp)
  await byText('Simpan sebagai draft')
  await wait(`document.body.innerText.includes('Artikel publik sudah berubah')`)
  assert.equal(writes.length, writesBeforeCategoryChange)
  assert.equal(draft, undefined)
  assert.equal(await js(`${q(title)}.value`), 'Revisi dari halaman lama')
  console.log('Verified a category-only live change blocks a stale editor before draft creation')

  const slugInput = '#article-slug'
  const typeSuffix = async (prefix, suffix) => {
    await js(`${q(slugInput)}.focus(); ${q(slugInput)}.setSelectionRange(${prefix.length}, ${prefix.length})`)
    await c('Input.dispatchKeyEvent', { type: 'keyDown', key: '-', code: 'Minus', windowsVirtualKeyCode: 189, text: '-' })
    await c('Input.dispatchKeyEvent', { type: 'keyUp', key: '-', code: 'Minus', windowsVirtualKeyCode: 189 })
    assert.equal(await js(`${q(slugInput)}.value`), `${prefix}-`)
    if (suffix) await c('Input.insertText', { text: suffix })
  }
  await c('Page.navigate', { url: `${fixture.origin}/articles/create` })
  await editor('')
  await fill(title, 'Panduan Baru')
  await wait(`${q(slugInput)}.value === 'panduan-baru'`)
  await typeSuffix('panduan-baru', 'manual')
  await typeSuffix('panduan-baru-manual', '')
  await byText('Simpan sebagai draft')
  await list(0)

  await c('Page.navigate', { url: `${fixture.origin}/articles/${draftId}/edit?draft=1` })
  await editor('Panduan Baru')
  await typeSuffix('panduan-baru-manual', 'edit')
  await js(`${q(slugInput)}.blur()`)
  await byText('Simpan sebagai draft')
  await list(0)

  scheduled = { ...original, publishedAt: new Date(Date.now() + 86_400_000).toISOString() }
  await c('Page.navigate', { url: `${fixture.origin}/articles/${articleId}/edit?cms=1` })
  await editor(original.title)
  assert.equal(await js(`${q(slugInput)}.readOnly`), false)
  const editLayout = {}
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await setViewport(width, height)
    await js('scrollTo(0, 0)')
    const { data } = await c('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(artifacts, `edit-article-${width}.png`), Buffer.from(data, 'base64'))
    editLayout[width] = await js(`(() => {
      const form = document.querySelector('#article-create-form'), grid = form.querySelector('.grid.items-start'),
        panel = document.querySelector('[aria-labelledby="article-information-title"]'), button = form.querySelector('button[aria-label="Simpan perubahan"]'),
        style = (el, names) => names.map(name => getComputedStyle(el)[name]);
      return { form: style(form, ['maxWidth','width']), grid: style(grid, ['gridTemplateColumns','gap']),
        h1: style(form.querySelector('h1'), ['fontSize','fontWeight','lineHeight','letterSpacing']),
        panel: style(panel, ['borderRadius','borderWidth']), heading: style(panel.querySelector('div'), ['paddingInlineStart','paddingBlockStart']),
        input: style(panel.querySelector('input'), ['fontSize','minHeight','borderRadius']),
        button: style(button, ['height','right','bottom','backgroundColor','borderRadius']) };
    })()`)
  }
  await writeFile(join(artifacts, 'edit-article-layout.json'), JSON.stringify(editLayout, null, 2))
  await typeSuffix(slug, 'jadwal')
  await click('button[aria-label="Simpan perubahan"]')
  await wait(`!!${q('dialog[open]')}`)
  await byText('Simpan, tetap terjadwal')
  await wait(`!${q('button[aria-label="Simpan perubahan"]')}?.disabled`)
  assert.deepEqual(slugWrites, [
    ['POST', '/cms/article-drafts', 'panduan-baru-manual'],
    ['PUT', draftPath, 'panduan-baru-manual-edit'],
    ['PUT', `/cms/articles/${articleId}`, `${slug}-jadwal`],
  ])
  console.log('Verified manual slug hyphens in draft POST/PUT and scheduled article PUT')

  const createLink = 'a[href="/articles/create"]'
  const review = 'dialog[aria-labelledby="publication-review-title"][open]'
  const picker = 'dialog[aria-labelledby="publication-picker-title"][open]'
  const submittedTime = 'fieldset time[datetime]'
  const submit = label => click(`button[type="submit"][aria-label="${label}"]`)
  const routeIs = path => wait(`location.pathname + location.search === ${JSON.stringify(path)}`)
  const openList = async () => {
    await c('Page.navigate', { url: `${fixture.origin}/articles` })
    await list(0)
  }
  const editPath = id => `/articles/${id}/edit?cms=1`
  const chooseTime = async (hour, minute, nextMonth = false) => {
    await click('#article-schedule')
    await wait(`!!${q(picker)}`)
    if (nextMonth) {
      await click(`${picker} [aria-label="Bulan berikutnya"]`)
      await click(`${picker} button[aria-pressed]:not(:disabled)`)
    }
    await fill(`${picker} input[max="23"]`, hour)
    await fill(`${picker} input[max="59"]`, minute)
    await byText('Pilih waktu')
  }
  const prepareNew = async name => {
    await openList()
    await click(createLink)
    await editor('')
    await wait(`!${q('#article-category')}.disabled && !!${q('#article-category option[value="category"]')}`)
    await fill(title, name)
    await fill('#article-summary', 'Ringkasan penjadwalan fixture.')
    await fill('#article-cover-alt', 'Sampul fixture')
    await fill('#key-point-1', 'Poin fixture')
    await js(`${q('#article-category')}.value = 'category'; ${q('#article-category')}.dispatchEvent(new Event('change', { bubbles: true }))`)
    await js(`(() => {
      const files = new DataTransfer()
      files.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9V8AAAAASUVORK5CYII='), ch => ch.charCodeAt(0))], 'fixture.png', { type: 'image/png' }))
      const input = ${q('#article-cover')}
      input.files = files.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
      ${q(bodyEditor)}.editor.commands.setContent('<p>Isi penjadwalan fixture.</p>')
    })()`)
  }
  const prepareSchedule = async () => {
    await click('input[name="publication-mode"][value="schedule"]')
    await chooseTime('09', '15', true)
    await submit('Jadwalkan artikel')
    await wait(`!!${q(review)}`)
  }
  const confirmTwice = () => js(`{
    const button = [...${q(review)}.querySelectorAll('button')].find(e => e.textContent.trim() === 'Ya, jadwalkan')
    button.click(); button.click()
  }`)
  const currentContent = () => js(`({ title: ${q(title)}.value, bodyHtml: ${q(bodyEditor)}.editor.getHTML() })`)
  const typeInto = async selector => {
    await js(`${q(selector)}.focus()`)
    const focused = await js(`document.activeElement === ${q(selector)}`)
    await c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'x', code: 'KeyX', windowsVirtualKeyCode: 88, text: 'x' })
    await c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'x', code: 'KeyX', windowsVirtualKeyCode: 88 })
    return focused
  }
  const assertContentLocked = async expected => {
    for (const selector of [title, bodyEditor]) {
      assert.equal(await typeInto(selector), false, `${selector} accepted focus during scheduling`)
      assert.deepEqual(await currentContent(), expected)
    }
  }
  const waitForSchedule = async () => {
    for (let i = 0; i < 150 && !respondToSchedule; i++) await delay(40)
    assert.ok(respondToSchedule, `Scheduling request did not reach fixture: ${JSON.stringify(writes)}`)
  }
  const releaseSchedule = () => {
    const respond = respondToSchedule
    respondToSchedule = undefined
    respond()
  }
  const assertSentContent = expected => {
    const { title, bodyHtml } = newArticleRequests.at(-1).payload
    assert.deepEqual({ title, bodyHtml }, expected)
  }
  const assertScheduledEditor = async article => {
    await routeIs(editPath(article.id))
    await editor(article.title)
    assert.equal(await js(`${q(bodyEditor)}.editor.getHTML()`), article.bodyHtml)
    assert.equal(await js(`${q(submittedTime)}.getAttribute('datetime')`), article.publishedAt)
    assert.equal(await js(`${q('fieldset legend')}.textContent.trim()`), 'Terjadwal')
    assert.equal(article.status, 'SCHEDULED')
    assert.equal(await js('document.documentElement.scrollWidth <= innerWidth + 1'), true)
  }

  // A fresh create on both viewports: use only the returned ID, not the slug or draft ID.
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await setViewport(width, height)
    await prepareNew(`Artikel terjadwal ${width}`)
    await prepareSchedule()
    const before = newArticleRequests.length
    const beforeConfirms = confirms.length
    const { entries, currentIndex } = await c('Page.getNavigationHistory')
    const content = await currentContent()
    await confirmTwice()
    await waitForSchedule()
    await routeIs('/articles/create')
    await assertContentLocked(content)
    assertSentContent(content)
    assert.equal(await js(`${q('button[aria-label="Jadwalkan artikel"]')}.disabled`), true)
    releaseSchedule()
    await wait(`location.search === '?cms=1'`)
    const article = [...newArticles.values()].at(-1)
    assert.equal(newArticleRequests.length, before + 1)
    assert.equal(article.publishedAt, newArticleRequests.at(-1).scheduledAt)
    assert.equal(confirms.length, beforeConfirms)
    await assertScheduledEditor(article)
    assert.deepEqual(await currentContent(), content)
    await c('Page.reload')
    await assertScheduledEditor(article)
    assert.equal(newArticleRequests.length, before + 1)

    await fill(title, `Isi diperbarui ${width}`)
    await js(`${q(bodyEditor)}.editor.commands.setContent('<p>Isi setelah edit.</p>')`)
    await chooseTime('10', '45')
    await submit('Simpan perubahan')
    await wait(`!!${q(review)}`)
    await byText('Simpan, tetap terjadwal')
    await wait(`document.body.innerText.includes('Jadwal tayang tersimpan.') && !${q('button[aria-label="Simpan perubahan"]')}`)
    await routeIs(editPath(article.id))
    const edited = newArticles.get(article.id)
    assert.equal(edited.title, `Isi diperbarui ${width}`)
    assert.equal(edited.bodyHtml, '<p>Isi setelah edit.</p>')
    assert.equal(Date.parse(edited.publishedAt) - Date.parse(article.publishedAt), 90 * 60_000)
    await c('Page.reload')
    await assertScheduledEditor(edited)

    const beforeDelete = writes.length
    accept = false
    await byText('Hapus artikel')
    assert.match(confirms.at(-1), /Hapus artikel/)
    assert.equal(writes.length, beforeDelete)
    await assertScheduledEditor(edited)
    accept = true
    if (width === 390) {
      await byText('Hapus artikel')
      await routeIs('/articles')
      assert.deepEqual(writes.slice(beforeDelete), [`DELETE /cms/articles/${article.id}`])
      assert.equal(newArticles.has(article.id), false)
    } else {
      const history = await c('Page.getNavigationHistory')
      assert.equal(history.currentIndex, currentIndex)
      assert.equal(history.entries[currentIndex].url, `${fixture.origin}${editPath(article.id)}`)
      assert.equal(history.entries[currentIndex - 1].id, entries[currentIndex - 1].id)
      await js('history.back()')
      await list(0)
      assert.equal(newArticleRequests.length, before + 1)
      await click(`a[href="${editPath(article.id)}"]`)
      await assertScheduledEditor(edited)
      await byText('Hapus artikel')
      await routeIs('/articles')
      assert.deepEqual(writes.slice(beforeDelete), [`DELETE /cms/articles/${article.id}`])
    }
    console.log(`Verified create → scheduled editor, reload, reschedule, and delete/cancel at ${width}px`)
  }

  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await setViewport(width, height)
    const path = `/articles/${draftId}/edit?draft=1`
    const name = `Draft siap dijadwalkan ${width}`
    standaloneDraft = { ...makeDraft({ ...structuredClone(snapshot(original)), title: name, slug: `draft-siap-dijadwalkan-${width}` }), articleId: null }
    await c('Page.navigate', { url: `${fixture.origin}${path}` })
    await editor(name)
    await fill(title, `Judul dari draft ${width}`)
    await js(`${q(bodyEditor)}.editor.commands.setContent('<p>Isi terbaru dari draft.</p>')`)
    await prepareSchedule()
    const content = await currentContent()
    await js(`window.removeEditGuard = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$router.beforeEach(to => {
      if (to.query.cms === '1') return new Promise(resolve => { window.finishEditNavigation = resolve })
    })`)
    const beforeDraft = newArticleRequests.length
    const beforeWrites = writes.length
    await confirmTwice()
    await waitForSchedule()
    await assertContentLocked(content)
    assertSentContent(content)
    releaseSchedule()
    await wait(`typeof window.finishEditNavigation === 'function'`)
    await routeIs(path)
    await assertContentLocked(content)
    await js(`window.finishEditNavigation(${width === 390})`)
    const fromDraft = [...newArticles.values()].at(-1)
    assert.equal(standaloneDraft, undefined)
    assert.equal(newArticleRequests.length, beforeDraft + 1)
    if (width === 1440) {
      const draftLink = `a[href="${editPath(fromDraft.id)}"]`
      await wait(`!!${q(draftLink)}`)
      await routeIs(path)
      await assertContentLocked(content)
      assert.equal(await js(`!!${q('button[aria-label="Jadwalkan artikel"]')}`), false)
      detailFailure = true
      await js('window.removeEditGuard()')
      await click(draftLink)
      await routeIs(editPath(fromDraft.id))
      await wait(`document.body.innerText.includes('Artikel tidak dapat dimuat')`)
      detailFailure = false
      await c('Page.reload')
    }
    await assertScheduledEditor(fromDraft)
    assert.deepEqual(await currentContent(), content)
    assert.deepEqual(writes.slice(beforeWrites), [`PUT ${draftPath}`, `POST ${draftPath}/publish`])
    console.log(`Verified draft keyboard lock during save and navigation${width === 1440 ? ', including blocked redirect and fallback' : ''} at ${width}px`)
  }

  for (const failure of [400, 503]) {
    createFailure = failure
    const name = `Artikel gagal ${failure}`
    await prepareNew(name)
    await prepareSchedule()
    const before = newArticleRequests.length
    const size = newArticles.size
    const scheduleText = await js(`${q('#article-schedule-value')}.textContent`)
    const content = await currentContent()
    await confirmTwice()
    await waitForSchedule()
    await assertContentLocked(content)
    assertSentContent(content)
    releaseSchedule()
    const error = failure === 400 ? 'FIXTURE_VALIDATION_ERROR' : 'Hasil publikasi belum dapat dikonfirmasi.'
    await wait(`document.body.innerText.includes(${JSON.stringify(error)})`)
    await routeIs('/articles/create')
    await editor(name)
    assert.equal(await js(`${q(bodyEditor)}.editor.getHTML()`), '<p>Isi penjadwalan fixture.</p>')
    assert.equal(await js(`${q('#article-schedule-value')}.textContent`), scheduleText)
    assert.equal(newArticleRequests.length, before + 1)
    assert.equal(newArticles.size, size + (failure === 503 ? 1 : 0))
    assert.equal(await js(`${q('button[aria-label="Jadwalkan artikel"]')}.disabled`), failure === 503)
    if (failure === 400) {
      assert.equal(await typeInto(title), true)
      assert.equal(await typeInto(bodyEditor), true)
      const edited = await currentContent()
      assert.notEqual(edited.title, content.title)
      assert.notEqual(edited.bodyHtml, content.bodyHtml)
    }
  }
  createFailure = 0
  await prepareNew('Artikel terbit langsung')
  await click('#publication-now')
  await submit('Terbitkan artikel')
  await wait(`!!${q(review)}`)
  await byText('Ya, terbitkan sekarang')
  await wait(`document.body.innerText.includes('Artikel berhasil diterbitkan.')`)
  await routeIs('/articles/create')
  assert.equal(newArticleRequests.at(-1).scheduledAt, undefined)
  assert.equal([...newArticles.values()].at(-1).status, 'PUBLISHED')
  console.log('Verified draft scheduling, navigation fallback, detail failure/reload, rejected/uncertain saves, single-submit, Back, and direct publication')
  console.log(`Screenshots: ${artifacts}`)
} finally {
  respondToSchedule?.()
  ws?.close()
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = once(chrome, 'exit')
    chrome.kill()
    await exited
  }
  await fixture.stop()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
