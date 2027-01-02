import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const site = 'https://web-fixture.test'
const primary = 'delivery-order-artinya'
const slugs = [primary, 'kedua', 'mobile-a', 'api-error', 'hilang', 'mobile-b']
const route = slug => `/artikel/${slug}`
const cover = { id: 'cover', url: '/favicon-eth.png', width: 512, height: 512 }
const author = { id: 'author', name: 'Penulis Uji', slug: 'penulis', jobTitle: 'Editor', bio: 'Profil penulis.', linkedinUrl: '' }
const cards = slugs.map(slug => ({
  id: slug, slug, title: `Artikel ${slug}`, metaDescription: 'Ringkasan fixture',
  publishedAt: '2025-01-01T16:59:00Z', updatedAt: slug === 'kedua' ? '2025-01-01T16:59:30Z' : '2025-01-01T17:00:00Z',
  cover, coverImageAlt: 'Sampul fixture', tags: slug === 'kedua' ? [{ id: 'logistik', name: 'logistik', slug: 'logistik' }] : [], author,
  category: { id: 'logistik', slug: 'logistik', name: 'Logistik' },
}))
const catalogFor = (items) => ({ items, pagination: { page: 1, limit: 100, total: items.length, totalPages: 1 } })

async function until(read, message, timeout = 5_000) {
  const end = Date.now() + timeout
  do {
    const value = await read()
    if (value) return value
    await delay(25)
  } while (Date.now() < end)
  assert.fail(message)
}

async function start(t, command, args, stream, pattern, env = process.env, timeout) {
  const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return
    const exited = once(child, 'exit')
    child.kill()
    await exited
  })
  let output = ''
  let failure
  child.once('error', error => { failure = error })
  for (const name of ['stdout', 'stderr']) {
    child[name].setEncoding('utf8').on('data', chunk => { if (name === stream) output += chunk })
  }
  return until(() => {
    if (failure) throw failure
    assert.equal(child.exitCode, null, output)
    return output.match(pattern)?.[1]
  }, `No listening address from ${command}`, timeout)
}

test('article navigation keeps the loading shell stable and cached content visible', { timeout: 60_000 }, async (t) => {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to Chrome/Chromium and build web first')
  const gates = new Map()
  const requests = []
  let sidebar = null
  let sidebarStatus = 200
  let sidebarReads = 0
  let fail = true
  let failPrimary = false
  let authorAvatarUrl = cover.url
  let mobileA = 'a'
  let linkedBanners = false
  let showMobileFaq = false
  const internalCta = '/artikel/kedua?from=banner&ref=%2f#kontak'
  const defaultWhatsapp = 'https://wa.me/6281323459722?text=' + encodeURIComponent('Halo, saya tertarik untuk import barang dari China, boleh tanya-tanya dulu? ETH-WB')
  const customWhatsapp = 'https://wa.me/62123?text=Halo%20CMS'
  const invalidCta = '//elsewhere.test'
  let catalog = catalogFor(cards.filter(card => !card.slug.startsWith('mobile-')))
  const bannerMedia = (id) => ({
    id, kind: 'BANNER_ILLUSTRATION', url: `http://127.0.0.1:${api.address().port}/fixture-mobile-${id}.svg`,
    mimeType: 'image/svg+xml', sizeBytes: 150, width: 480, height: 280,
  })
  const api = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://fixture.test')
    const send = (data, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ data }))
    if (pathname === '/article-sidebar-cta') {
      sidebarReads++
      return res.writeHead(sidebarStatus, { 'content-type': 'application/json' }).end(JSON.stringify({ request_id: 'sidebar-fixture', data: sidebar }))
    }
    if (pathname === '/fixture-sidebar-broken') return res.writeHead(404).end()
    if (pathname === '/fixture-sidebar-custom') {
      return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1920"><rect width="1240" height="1920" fill="#17675d"/><circle cx="620" cy="960" r="400" fill="#e1baa0"/></svg>')
    }
    if (pathname.startsWith('/fixture-mobile-')) {
      if (pathname === '/fixture-mobile-broken.svg') return res.writeHead(404).end()
      const color = pathname.endsWith('-a.svg') ? '#536ba4' : '#17675d'
      return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(
        `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="280"><rect width="480" height="280" fill="${color}"/><circle cx="240" cy="140" r="80" fill="white"/></svg>`,
      )
    }
    if (pathname === '/authors/penulis' || pathname === '/authors/previous-penulis')
      return send({ slug: 'penulis' })
    if (pathname === '/article-homepage') return send({ featured: [], popular: [], categories: [], allArticles: catalog })
    if (pathname === '/articles') return send(catalog)
    const slug = pathname.split('/').at(-1)
    requests.push(pathname)
    await gates.get(slug)?.promise
    if (slug === 'hilang') return send(null, 404)
    if (slug === 'api-error' && fail) return send(null, 503)
    if (slug === primary && failPrimary) return send(null, 503)
    const card = cards.find(card => card.slug === slug)
    if (!card) return send(null, 404)
    send({
      ...card, seoTitle: `SEO ${slug}`, seoDescription: `Deskripsi ${slug}`, seoKeywords: ['logistik'], keyPoints: [],
      author: { ...card.author, avatarUrl: authorAvatarUrl },
      bodyHtml: `<h2>Pengantar</h2><p>Isi ${slug}. <a href="/referensi" target="_blank" rel="sponsored">Sponsor</a> <a href="https://example.test/paid" target="_blank" rel="noopener noreferrer nofollow sponsored">Sponsor nofollow</a> <a href="/biasa" target="_blank" rel="">Tanpa atribut pilihan</a></p>`,
      banner: {
        id: 'banner', title: 'Banner', description: 'Deskripsi banner', image: cover,
        ...(linkedBanners && { linkUrl: slug === 'mobile-a' ? internalCta : slug === 'mobile-b' ? invalidCta : slug === primary ? null : customWhatsapp }),
        mobileImage: slug === 'mobile-a' ? bannerMedia(mobileA) : slug === 'mobile-b' ? bannerMedia('b') : null,
        mobileImageAlt: slug === 'mobile-a' ? `Gambar mobile ${mobileA.toUpperCase()}` : slug === 'mobile-b' ? 'Gambar mobile B' : null,
      },
      faq: slug === primary || (slug === 'mobile-a' && showMobileFaq) ? {
        subtitle: 'Pertanyaan umum',
        items: [{ question: 'Apa itu delivery order?', answerHtml: '<p>Jawaban fixture.</p>' }],
      } : undefined,
    })
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => {
    for (const gate of gates.values()) gate.resolve()
    api.closeAllConnections()
    api.close()
  })
  const entry = process.env.ARTICLE_WEB_ENTRY ?? fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))
  const origin = await start(t, process.execPath, [entry], 'stdout', /Listening on (http:\/\/127\.0\.0\.1:\d+)/, {
    ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: '0',
    NUXT_API_BASE_URL: `http://127.0.0.1:${api.address().port}`, NUXT_PUBLIC_SITE_URL: site,
  })
  const profile = await mkdtemp(join(tmpdir(), 'web-article-chrome-'))
  const debuggerUrl = await start(t, process.env.CHROME_BIN, [
    '--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank',
  ], 'stderr', /DevTools listening on (ws:\/\/\S+)/, process.env, 20_000)
  t.after(() => rm(profile, { recursive: true, force: true, maxRetries: 5 }))
  const pageTargets = async () => (await (await fetch(`http://${new URL(debuggerUrl).host}/json/list`)).json()).filter(target => target.type === 'page')
  const [target] = await pageTargets()
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  t.after(() => socket.close())
  await once(socket, 'open')
  let seq = 0
  const pending = new Map()
  const hydrationWarnings = []
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.method === 'Runtime.consoleAPICalled') {
      hydrationWarnings.push(...message.params.args.map(arg => arg.value)
        .filter(value => typeof value === 'string' && /hydration.*mismatch/i.test(value)))
    }
    pending.get(message.id)?.(message)
    pending.delete(message.id)
  }
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, message => message.error ? reject(new Error(message.error.message)) : resolve(message.result))
      socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async function js(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true })
    assert.ok(!result.exceptionDetails, `${expression}: ${result.exceptionDetails?.exception?.description}`)
    return result.result.value
  }
  const wait = (expression, message = expression) => until(() => js(expression), message)
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const visible = selector => `${q(selector)}?.checkVisibility()`
  const heading = slug => `${q('#article-detail-title')}?.textContent.trim() === ${JSON.stringify(`Artikel ${slug}`)}`
  const dates = () => js(`[...document.querySelectorAll('[aria-labelledby="article-detail-title"] dl > div')].map(row => [row.querySelector('dt').textContent.trim(), row.querySelector('dd').textContent.trim()])`)
  const path = value => `location.pathname === ${JSON.stringify(value)}`
  const hydrated = `${q('#__nuxt')}?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`
  const click = selector => js(`${q(selector)}.click()`)
  const articleLink = slug => `main a[href="${route(slug)}"]`
  const loading = `main [role="status"]`
  const gone = selector => `!${q(selector)}`
  const count = slug => requests.filter(pathname => pathname === `/articles/${slug}`).length
  await cdp('Runtime.enable')
  await cdp('Page.enable')

  async function open(pathname, ready) {
    await cdp('Page.navigate', { url: origin + pathname })
    await wait(`${path(pathname)} && ${hydrated} && (${ready})`)
  }

  async function holdDetail(slug, trigger = articleLink(slug)) {
    const before = count(slug)
    const gate = Promise.withResolvers()
    gates.set(slug, gate)
    try {
      await click(trigger)
      await until(() => count(slug) > before, `No detail request for ${slug}`)
      await wait(`${path(route(slug))} && ${visible(loading)} && ${q(loading)}.innerText === 'Memuat artikel…'`,
        `Expected a visible article loading state while the ${slug} response was still held`)
      assert.ok(await js(gone('#article-detail-title')), 'Must not show the previous article while loading')
      assert.equal(count(slug), before + 1)
      return () => {
        gates.delete(slug)
        gate.resolve()
      }
    }
    catch (error) {
      gate.resolve()
      throw error
    }
  }

  async function checkLayout(width, height, state, capture = true) {
    const layout = await js(`(() => {
      const main = document.querySelector('main')
      const header = document.querySelector('header')
      const status = main.querySelector('[role="status"]')
      const state = status || main.querySelector('[role="alert"]')
      const rect = state?.getBoundingClientRect()
      const panel = state?.closest('main > div')
      const footer = document.querySelector('#footer')
      const navButton = header.querySelector('nav button')
      const headerColor = getComputedStyle(header).backgroundColor
      const navColor = getComputedStyle(navButton).color
      const viewport = document.documentElement.clientWidth
      return {
        scroll: document.documentElement.scrollWidth - viewport,
        overflow: [...main.querySelectorAll('*')].filter(el => {
          const box = el.getBoundingClientRect()
          return el.checkVisibility() && box.width > 0 && (box.left < -1 || box.right > viewport + 1)
        }).map(el => el.tagName),
        nav: header.querySelector('nav').checkVisibility(),
        hamburger: header.querySelector('[aria-label="Buka menu navigasi"]').checkVisibility(),
        stateInView: rect ? rect.top >= header.getBoundingClientRect().bottom && rect.bottom <= innerHeight : false,
        background: panel && getComputedStyle(panel).backgroundColor,
        headerMargin: parseFloat(getComputedStyle(header).marginBottom),
        headerColor,
        navColor,
        overlayNav: navButton.classList.contains('text-white'),
        footerTop: footer?.getBoundingClientRect().top,
        footerInFlow: footer && !['absolute', 'fixed'].includes(getComputedStyle(footer).position),
        scrollY,
      }
    })()`)
    assert.equal(layout.scroll, 0, `${width}×${height} ${state}: document overflow`)
    assert.deepEqual(layout.overflow, [], `${width}×${height} ${state}: main overflow`)
    assert.equal(layout.nav, width >= 1024)
    assert.equal(layout.hamburger, width < 1024)
    if (state === 'loading' || state === 'error') {
      assert.equal(layout.scrollY, 0, `${width}×${height} ${state}: expect initial scroll position`)
      assert.equal(layout.background, 'rgb(255, 255, 255)')
      assert.equal(layout.headerMargin, 0, 'Light navbar must reserve its own space')
      assert.equal(layout.headerColor, 'rgb(255, 255, 255)', 'Navbar must have a white background')
      if (width >= 1024) assert.match(layout.navColor, /^oklch\(0\.[0-4]\d* /, 'Desktop navigation must use dark text on white')
      assert.ok(layout.stateInView, `${width}×${height} ${state}: status must clear the sticky header`)
      assert.ok(layout.footerInFlow && layout.footerTop >= height - 1, `${width}×${height} ${state}: footer starts at ${layout.footerTop}px`)
    }
    else if (state === 'success') {
      assert.equal(layout.headerMargin, width >= 1024 ? -70 : 0, 'Restore the original header placement when ready')
      if (width >= 1024) assert.ok(layout.overlayNav, 'Restore the white desktop navigation text at the top')
    }
    const artifacts = process.env.ARTICLE_BROWSER_ARTIFACTS
    if (capture && artifacts && [390, 1440].includes(width)) {
      await mkdir(artifacts, { recursive: true })
      // Capture the final navbar colors, not an intermediate CSS transition.
      await cdp('Runtime.evaluate', {
        expression: `document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => {
          const animations = document.querySelector('header').getAnimations({ subtree: true })
          Promise.allSettled(animations.map(animation => animation.finished)).then(resolve)
        })))`,
        awaitPromise: true,
      })
      const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(artifacts, `${state}-${width}.png`), Buffer.from(data, 'base64'))
    }
  }

  // A held upstream response makes the regression deterministic (no sleep to
  // guess whether it is still pending). Full reload clears the in-memory cache.
  for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
    const height = width === 1280 ? 480 : width === 320 ? 400 : 900
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 })
    await open('/artikel', visible(articleLink(primary)))
    const release = await holdDetail(primary)
    await checkLayout(width, height, 'loading')
    release()
    await wait(`${heading(primary)} && ${gone(loading)}`)
    await checkLayout(width, height, 'success')
    assert.deepEqual(await js(`Array.from(document.querySelectorAll('.article-body a'), a => [a.getAttribute('target'), a.getAttribute('rel')])`), [['_blank', 'sponsored'], ['_blank', 'noopener noreferrer nofollow sponsored'], ['_blank', '']])
    assert.deepEqual(await dates(), [['Terakhir Diperbarui', '2 Januari 2025'], ['Diterbitkan', '1 Januari 2025']])
    const banner = '.article-body + section[aria-labelledby^="illustrated-cta-"]'
    const mobileBanner = '#article-mobile-quote'
    const toc = 'button[aria-controls="mobile-blog-toc"]'
    const authorBox = 'section[aria-labelledby="article-author-title"]'
    assert.equal(await js(visible(banner)), width >= 1024, `${width}px: CTA is desktop-only`)
    assert.equal(await js(visible(mobileBanner)), width < 1024, `${width}px: show only the matching CTA variant`)
    assert.equal(await js(visible('#article-faq')), true)
    assert.equal(await js(visible(authorBox)), true)
    assert.ok(await js(`(() => {
      const [body, cta, faq, author] = [${q('.article-body')}, ${q(width >= 1024 ? banner : mobileBanner)}, ${q('#article-faq')}, ${q(authorBox)}].map(el => el.getBoundingClientRect())
      return body.bottom <= cta.top && cta.bottom <= faq.top && faq.bottom <= author.top
    })()`), `${width}px: expected body → CTA → FAQ → author box`)
    if (width >= 1024) {
      const gap = await js(`${q(banner)}.getBoundingClientRect().top - ${q('.article-body > p:last-child')}.getBoundingClientRect().bottom`)
      assert.equal(gap, width >= 1280 ? 40 : 32, `${width}px: spacing between the last paragraph and CTA`)
    }
    assert.equal(await js(visible(toc)), width < 1024)
    if (width < 1024) {
      assert.equal(await js(`${q(toc)}.textContent.trim()`), 'Daftar isi')
      assert.equal(await js(`${q('#mobile-blog-toc')}.getAttribute('aria-label')`), 'Daftar isi')
      const cta = `${mobileBanner} a[href^="https://wa.me/"]`
      assert.equal(await js(`${q(cta)}.textContent.trim()`), 'Konsultasi Gratis')
      assert.ok(await js(`${q(cta)}.getBoundingClientRect().height >= 44`))
      assert.ok(await js(visible(`${mobileBanner} a[href="mailto:ethcargo@hotmail.com"]`)))
      assert.ok(await js(`(() => {
        const images = ${q(mobileBanner)}.querySelectorAll('img, [role="img"]')
        return images.length === 1 && ${q(cta)}.contains(images[0])
      })()`), `${width}px: the CTA icon should be the only image in the mobile banner`)
      assert.deepEqual(await js(`(() => {
        const { left, right } = ${q(mobileBanner)}.getBoundingClientRect()
        return left === 0 && right === document.documentElement.clientWidth
      })()`), true, `${width}px: mobile banner should span the viewport excluding the scrollbar`)
      assert.ok(await js(`(() => {
        const card = ${q(authorBox)}
        const bounds = card.firstElementChild.getBoundingClientRect()
        const name = card.querySelector('h2').getBoundingClientRect()
        const profile = card.querySelector('a[href="/artikel/author/penulis"]')
        const link = profile.getBoundingClientRect()
        const bioBounds = [...card.querySelectorAll('p')].at(-1).getBoundingClientRect()
        return name.left > bounds.left && link.left === bounds.left && bioBounds.left === bounds.left
          && bioBounds.right === bounds.right && link.height >= 44
          && link.bottom <= bioBounds.top && bioBounds.top - link.bottom <= 4
      })()`), `${width}px: profile link and bio should align with the avatar and have a compact gap`)
    }
    if (process.env.ARTICLE_BROWSER_ARTIFACTS && [390, 1440].includes(width)) {
      await js(`${q('.article-body > p:last-child')}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
      await checkLayout(width, height, 'cta-spacing')
      await js(`${q(authorBox)}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
      await checkLayout(width, height, 'article-author')
    }
    t.diagnostic(`${width}×${height}: white loading, readable navbar, footer below fold, no horizontal overflow`)
  }

  const doc = await js('performance.timeOrigin')
  const releaseSecond = await holdDetail('kedua')
  await checkLayout(1440, 900, 'loading', false)
  releaseSecond()
  await wait(heading('kedua'))
  assert.deepEqual(await dates(), [['Diterbitkan', '1 Januari 2025']])
  assert.ok(await js(gone('#article-faq')))
  assert.ok(await js(visible('section[aria-labelledby="article-author-title"]')))
  await js('history.back()')
  await wait(`${path(route(primary))} && ${heading(primary)}`)
  await js('history.back()')
  await wait(`${path('/artikel')} && ${visible(articleLink(primary))}`)
  await js('history.forward()')
  await wait(`${path(route(primary))} && ${heading(primary)}`)
  await js('history.forward()')
  await wait(`${path(route('kedua'))} && ${heading('kedua')}`)
  assert.equal(await js('performance.timeOrigin'), doc, 'Navigation must stay in the same document')
  assert.equal(count(primary), 7)
  assert.equal(count('kedua'), 1)

  await js('history.back()')
  await wait(`${path(route(primary))} && ${heading(primary)}`)
  // Invalidate the real Vue Query entry without altering production cache timings.
  const queryClient = `${q('#__nuxt')}.__vue_app__._context.provides.VUE_QUERY_CLIENT`
  const queryKey = JSON.stringify(['articles', 'detail', primary])
  const refetch = async () => {
    const before = count(primary)
    const gate = Promise.withResolvers()
    gates.set(primary, gate)
    try {
      await js(`void ${queryClient}.invalidateQueries({ queryKey: ${queryKey}, exact: true })`)
      await until(() => count(primary) > before, 'Expected a background detail request')
      assert.ok(await js(`${heading(primary)} && ${gone(loading)}`), 'Cached article must stay visible while refetching')
    }
    finally {
      gates.delete(primary)
      gate.resolve()
    }
    await wait(`${queryClient}.getQueryState(${queryKey}).fetchStatus === 'idle'`)
    assert.ok(await js(`${heading(primary)} && ${gone('main [role="alert"]')}`), 'Cached article must stay visible after refetch')
  }
  failPrimary = true
  await refetch()
  assert.equal(await js(`${queryClient}.getQueryState(${queryKey}).status`), 'error')
  failPrimary = false
  await refetch()
  assert.equal(await js(`${queryClient}.getQueryState(${queryKey}).status`), 'success')

  const releaseError = await holdDetail('api-error')
  releaseError()
  const retryButton = 'main [role="alert"] button'
  await wait(visible(retryButton))
  assert.ok(await js(`${q('main [role="alert"]')}.innerText.includes('Artikel belum dapat dimuat')`))
  await checkLayout(1440, 900, 'error')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, mobile: false, deviceScaleFactor: 1 })
  await checkLayout(390, 900, 'error')
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  const retry = await js(`(() => {
    const button = ${q(retryButton)}
    button.focus()
    const { width, height } = button.getBoundingClientRect()
    return { focused: document.activeElement === button && button.matches(':focus-visible'), width, height }
  })()`)
  assert.ok(retry.focused && retry.width >= 44 && retry.height >= 44, `Retry focus and touch target: ${JSON.stringify(retry)}`)
  fail = false
  const releaseRetry = await holdDetail('api-error', retryButton)
  releaseRetry()
  await wait(heading('api-error'))
  assert.equal(count('api-error'), 2)

  const releaseMissing = await holdDetail('hilang')
  releaseMissing()
  await wait(`document.body.innerText.includes('Artikel tidak ditemukan') && document.body.innerText.includes('404')`)
  assert.equal(count('hilang'), 1)

  const before = count(primary)
  const ssrGate = Promise.withResolvers()
  gates.set(primary, ssrGate)
  let ssrResponded = false
  const ssr = fetch(origin + route(primary)).then((response) => {
    ssrResponded = true
    return response
  })
  try {
    await until(() => count(primary) > before, 'SSR must fetch the detail')
    assert.equal(ssrResponded, false, 'SSR must not send a loading shell while the response is held')
  }
  finally {
    gates.delete(primary)
    ssrGate.resolve()
  }
  const response = await ssr
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.match(html, /id="article-detail-title"/)
  assert.match(html, /<title>SEO delivery-order-artinya<\/title>/)
  assert.ok(html.includes(`rel="canonical" href="${site}${route(primary)}"`))
  assert.ok(!html.includes('Memuat artikel…'))
  assert.equal((await fetch(origin + route('hilang'))).status, 404)
  await open(route(primary), heading(primary))
  const direct = await js('performance.timeOrigin')
  await cdp('Page.reload')
  await wait(`performance.timeOrigin !== ${direct} && ${hydrated} && ${heading(primary)}`)
  assert.equal(count(primary), before + 3, 'Hydration must not repeat the fresh SSR detail query')
  const authorPath = '/artikel/author/penulis'
  const avatar = 'img[alt="Foto profil Penulis Uji"]'
  const authorSearch = 'main form[role="search"] input[type="search"]'
  const authorReady = `${q('#author-name')}?.textContent.trim() === 'Penulis Uji'`
  await open(authorPath, `${authorReady} && ${q(avatar)}?.naturalWidth > 0`)
  const authorTimeOrigin = await js('performance.timeOrigin')
  await js(`${q('#__nuxt')}.__vue_app__.config.globalProperties.$nuxt.$router.push('/artikel/author/previous-penulis/search?q=kedua&topic=logistik#all-articles')`)
  await wait(`${path(authorPath + '/search')} && ${authorReady} && ${visible('#all-articles a[href="/artikel/kedua"]')}`)
  assert.equal(await js('performance.timeOrigin'), authorTimeOrigin, 'Author alias navigation stays inside the SPA')
  assert.equal(await js("new URLSearchParams(location.search).get('q')"), 'kedua')
  assert.equal(await js("new URLSearchParams(location.search).get('topic')"), 'logistik')
  assert.equal(await js('location.hash'), '#all-articles')
  await open(authorPath, `${authorReady} && ${q(avatar)}?.naturalWidth > 0`)
  await cdp('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true })
  for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 })
    const size = width < 1024 ? 48 : 64
    await wait(`innerWidth === ${width}`)
    assert.deepEqual(await js(`[${q(avatar)}.width, ${q(avatar)}.height]`), [size, size])
    assert.ok(await js('document.documentElement.scrollWidth <= innerWidth'), `Author profile overflows at ${width}px`)
    const searchFit = await js(`(() => {
      const input = ${q(authorSearch)}
      const style = getComputedStyle(input)
      const placeholder = getComputedStyle(input, '::placeholder')
      const context = document.createElement('canvas').getContext('2d')
      context.font = [placeholder.fontStyle, placeholder.fontWeight, placeholder.fontSize, placeholder.fontFamily].join(' ')
      const available = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      return { available, text: context.measureText(input.placeholder).width }
    })()`)
    assert.ok(searchFit.text > 0 && searchFit.text <= searchFit.available, `Author search placeholder is clipped at ${width}px: ${JSON.stringify(searchFit)}`)
  }
  await js(`${q(authorSearch)}.focus()`)
  await cdp('Input.insertText', { text: 'kedua' })
  assert.equal(await js(`${q(authorSearch)}.value`), 'kedua')
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await wait(`${path(authorPath + '/search')} && new URLSearchParams(location.search).get('q') === 'kedua'`, 'Enter should open the author search URL')
  await wait(`${visible('#all-articles a[href="/artikel/kedua"]')} && ${gone(`#all-articles a[href="${route(primary)}"]`)}`, 'Author search should only show matching articles')
  assert.equal(await js(`${q(authorSearch)}.placeholder`), 'Cari artikel')
  await open(authorPath, authorReady)
  authorAvatarUrl = '/favicon-eth.png/not-an-image'
  await cdp('Page.reload')
  await wait(`${hydrated} && ${authorReady} && ${gone(avatar)}`)

  const resize = (width, height = 900) => cdp('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 })
  const image = 'img[alt^="Gambar mobile "]'
  const desktop = '.article-body + section[aria-labelledby^="illustrated-cta-"]'
  const fallback = '#article-mobile-quote'
  const desktopCta = `${desktop} a:not([href^="mailto:"])`
  const fallbackCta = `${fallback} a:not([href^="mailto:"])`
  const imageCta = `a:has(> ${image})`
  async function assertCta(selector, href) {
    await wait(`!!${q(selector)}`)
    assert.deepEqual(await js(`(() => {
      const a = ${q(selector)}
      return [a.tagName, a.getAttribute('href'), a.target, [...a.relList].sort()]
    })()`), ['A', href, '_blank', ['nofollow', 'noopener', 'noreferrer']])
  }
  const scrollBanner = () => js(`${q('.article-body > p:last-child')}.scrollIntoView({ block: 'start', behavior: 'instant' })`)
  const imageReady = id => `${visible(image)} && ${q(image)}.src.endsWith('/fixture-mobile-${id}.svg') && ${q(image)}.naturalWidth === 480`
  async function captureBanner(name) {
    const artifactDir = process.env.ARTICLE_BROWSER_ARTIFACTS
    if (!artifactDir) return
    await mkdir(artifactDir, { recursive: true })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 })
    await scrollBanner()
    // On desktop the sticky navbar switches to light colors after scrolling.
    // Wait for the scroll handler to run before sampling its CSS transitions.
    await wait(`scrollY > 24 && document.querySelector('header').classList.contains('bg-white') && !document.querySelector('header').className.includes('backdrop-blur')`)
    await wait(`Array.from(document.images).filter(img => img.checkVisibility() && img.getBoundingClientRect().top < innerHeight).every(img => img.complete)`)
    await cdp('Runtime.evaluate', {
      expression: `document.fonts.ready.then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))).then(() => Promise.allSettled(document.querySelector('header').getAnimations({ subtree: true }).map(animation => animation.finished))).then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))`,
      awaitPromise: true,
    })
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(artifactDir, `${name}.png`), Buffer.from(data, 'base64'))
  }
  authorAvatarUrl = cover.url
  catalog = catalogFor(cards.filter(card => card.slug !== 'mobile-b'))
  // Capture with the same data/state as the original desktop and fallback baseline.
  for (const [slug, width] of [[primary, 390], [primary, 1440], ['mobile-a', 1440]]) {
    await resize(width)
    await open(route(slug), heading(slug))
    await captureBanner(`banner-${slug}-${width}`)
  }
  linkedBanners = true
  await open(route('mobile-a'), heading('mobile-a'))
  await assertCta(desktopCta, internalCta)
  await captureBanner('banner-mobile-a-linked-1440')
  linkedBanners = false

  showMobileFaq = true
  await resize(390)
  const beforeMobile = count('mobile-a')
  await open(route('mobile-a'), heading('mobile-a'))
  const mobileDoc = await js('performance.timeOrigin')
  await scrollBanner()
  await wait(imageReady('a'))
  await captureBanner('banner-mobile-a-390')
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  for (const [width, height] of [[320, 400], [390, 900], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 480]]) {
    const mobile = width < 1024
    await resize(width, height)
    await checkLayout(width, height, 'mobile-image', false)
    assert.equal(await js(visible(desktop)), !mobile)
    assert.equal(await js(visible(image)), mobile)
    assert.ok(await js(gone(fallback)))
    const tocButton = 'button[aria-controls="mobile-blog-toc"]'
    assert.equal(await js(visible(tocButton)), mobile)
    assert.ok(await js(visible('#article-faq')))
    assert.ok(await js(`(() => {
      const [body, banner, faq, author] = [${q('.article-body')}, ${q(mobile ? image : desktop)}, ${q('#article-faq')}, ${q('#article-author-title')}].map(el => el.getBoundingClientRect())
      return body.bottom <= banner.top && banner.bottom <= faq.top && faq.bottom <= author.top
    })()`))
    if (mobile) {
      assert.ok(await js(`(() => {
        const img = ${q(image)}
        const { width, height, left, right } = img.getBoundingClientRect()
        const slot = img.parentElement.getBoundingClientRect()
        return Math.abs(height - width * 280 / 480) < 1
          && left === slot.left && right === slot.right
          && left === 0 && right === document.documentElement.clientWidth
          && img.alt === 'Gambar mobile A' && img.tabIndex === -1 && !img.closest('a, button')
          && img.parentElement.children.length === 1 && !img.parentElement.textContent.trim()
      })()`), `${width}px: mobile image should fill the same viewport width as the fallback, stay proportional, and be non-interactive`)
      await js(`${q(tocButton)}.focus({ preventScroll: true })`)
      assert.ok(await js(`${q(tocButton)}.matches(':focus-visible')`))
    }
    t.diagnostic(`${width}×${height}: banner variant, navbar, TOC, FAQ/order, and no overflow`)
  }
  for (const width of [1023, 1024, 1023]) {
    await resize(width)
    await wait(width < 1024 ? imageReady('a') : visible(desktop))
  }
  assert.equal(await js('performance.timeOrigin'), mobileDoc)
  assert.equal(count('mobile-a'), beforeMobile + 1, 'SSR hydration and resize must not fetch detail again')

  const router = `${q('#__nuxt')}.__vue_app__.config.globalProperties.$nuxt.$router`
  const navigate = slug => js(`void ${router}.push(${JSON.stringify(route(slug))})`)
  const mobileKey = JSON.stringify(['articles', 'detail', 'mobile-a'])
  const refetchMobile = () => js(`void ${queryClient}.refetchQueries({ queryKey: ${mobileKey}, exact: true })`)
  await resize(390)
  mobileA = 'broken'
  await refetchMobile()
  await scrollBanner()
  await wait(`${visible(fallback)} && ${gone(image)}`, 'Broken image must fall back on the same article')
  await captureBanner('banner-mobile-broken-390')
  assert.equal(count('mobile-a'), beforeMobile + 2, 'Image failure must not fetch article detail')
  await navigate('mobile-b')
  await wait(heading('mobile-b'))
  await scrollBanner()
  await wait(imageReady('b'))
  assert.equal(await js(`${q(image)}.alt`), 'Gambar mobile B')
  await navigate(primary)
  await wait(`${heading(primary)} && ${visible(fallback)} && ${gone(image)}`)
  await js('history.back()')
  await wait(`${path(route('mobile-b'))} && ${heading('mobile-b')}`)
  await scrollBanner()
  await wait(imageReady('b'))
  await js('history.back()')
  await wait(`${path(route('mobile-a'))} && ${heading('mobile-a')}`)
  await scrollBanner()
  await wait(`${visible(fallback)} && ${gone(image)}`)
  mobileA = 'updated'
  await refetchMobile()
  await scrollBanner()
  await wait(imageReady('updated'))
  assert.equal(await js(`${q(image)}.alt`), 'Gambar mobile UPDATED')
  await js('history.forward()')
  await wait(`${path(route('mobile-b'))} && ${heading('mobile-b')}`)
  await scrollBanner()
  await wait(imageReady('b'))
  await js('history.forward()')
  await wait(`${heading(primary)} && ${visible(fallback)} && ${gone(image)}`)
  assert.equal(await js('performance.timeOrigin'), mobileDoc)
  mobileA = 'broken'
  await open(route('mobile-a'), heading('mobile-a'))
  await scrollBanner()
  await wait(`${visible(fallback)} && ${gone(image)}`, 'Broken SSR image must fall back after hydration')
  const baseline = process.env.ARTICLE_BROWSER_BASELINE
  const artifacts = process.env.ARTICLE_BROWSER_ARTIFACTS
  async function identical(name, baselineName = name) {
    if (!baseline) return
    assert.ok(artifacts, 'Set ARTICLE_BROWSER_ARTIFACTS to compare with ARTICLE_BROWSER_BASELINE')
    const [before, after] = await Promise.all([readFile(join(baseline, `${baselineName}.png`)), readFile(join(artifacts, `${name}.png`))])
    assert.ok(before.equals(after), `Screenshot changed: ${name} vs ${baselineName}`)
  }
  for (const name of [`banner-${primary}-1440`, `banner-${primary}-390`, 'banner-mobile-a-1440', 'banner-mobile-a-390', 'banner-mobile-broken-390']) await identical(name)
  await identical('banner-mobile-a-linked-1440', 'banner-mobile-a-1440')

  const sidebarImage = 'aside:has(#article-toc-title) img'
  const sidebarLink = 'aside:has(#article-toc-title) a:has(img)'
  const sidebarKey = JSON.stringify(['article-sidebar-cta'])
  const state = `${queryClient}.getQueryState(${sidebarKey})`
  const fetchSidebar = async (status = 'success') => {
    const before = sidebarReads
    await js(`void ${queryClient}.refetchQueries({ queryKey: ${sidebarKey}, exact: true })`)
    await until(() => sidebarReads > before, 'No sidebar revalidation')
    await wait(`${state}.fetchStatus === 'idle' && ${state}.status === '${status}'`)
    assert.equal(sidebarReads, before + 1)
  }
  await resize(1440)
  const fresh = sidebarReads
  await open(route(primary), heading(primary))
  await scrollBanner()
  await wait(`${visible(sidebarImage)} && ${q(sidebarImage)}.naturalWidth > 0`)
  assert.deepEqual(await js(`[${q(sidebarImage)}.getAttribute('width'), ${q(sidebarImage)}.getAttribute('height')]`), ['1240', '1920'])
  const staticUrl = await js(`${q(sidebarImage)}.src`)
  const staticAlt = await js(`${q(sidebarImage)}.alt`)
  assert.equal(sidebarReads, fresh + 1, 'SSR fallback must not refetch on hydration')
  const geometry = () => js(`(() => {
    const selectors = ['aside:has(#article-toc-title)', '#article-toc-title', 'article[aria-labelledby="article-detail-title"]', '${sidebarImage}'];
    return selectors.map(s => { const {x,y,width,height}=document.querySelector(s).getBoundingClientRect(); return [x,y,width,height] });
  })()`)
  const oldLayout = await geometry()
  const media = { id: 'sidebar', kind: 'BANNER_ILLUSTRATION', url: staticUrl, mimeType: 'image/webp', sizeBytes: 12345, width: 1240, height: 1920 }
  sidebar = { key: 'ARTICLE_SIDEBAR_CTA', image: media, imageAlt: staticAlt, linkUrl: null, openInNewTab: false, updatedAt: '2026-12-24T12:00:00.000Z' }
  await fetchSidebar()
  await captureBanner('sidebar-same-1440')
  assert.deepEqual(await geometry(), oldLayout)
  await identical('sidebar-same-1440', `banner-${primary}-1440`)

  const mediaOrigin = `http://127.0.0.1:${api.address().port}`
  const customUrl = `${mediaOrigin}/fixture-sidebar-custom`
  const customReady = `${q(sidebarImage)}?.src === ${JSON.stringify(customUrl)} && ${q(sidebarImage)}.naturalWidth === 1240`
  sidebar = { ...sidebar, image: { ...media, url: customUrl }, imageAlt: 'CTA global fixture', linkUrl: '/artikel/kedua?from=cta#kontak' }
  await fetchSidebar()
  await wait(customReady)
  assert.deepEqual(await geometry(), oldLayout, 'A linked image at the same ratio must not change layout')
  assert.deepEqual(await js(`[${q(sidebarLink)}.getAttribute('href'), ${q(sidebarLink)}.getAttribute('target'), ${q(sidebarLink)}.getAttribute('rel')]`), [sidebar.linkUrl, '_blank', 'noopener noreferrer'])
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.ok(await js(`(() => { const el=${q(sidebarLink)}; el.focus({preventScroll:true}); return el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none' && el.querySelector('img').alt === 'CTA global fixture' })()`))
  await js('document.activeElement.blur()')
  await captureBanner('sidebar-custom-1440')
  sidebar = { ...sidebar, linkUrl: 'https://wa.me/62123?text=Halo%20ETH', openInNewTab: true }
  await fetchSidebar()
  assert.deepEqual(await js(`[${q(sidebarLink)}.getAttribute('href'), ${q(sidebarLink)}.target, ${q(sidebarLink)}.rel]`), [sidebar.linkUrl, '_blank', 'noopener noreferrer'])
  for (const [width, height] of [[320, 800], [390, 900], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 480]]) {
    await resize(width, height)
    await scrollBanner()
    await checkLayout(width, height, 'sidebar-custom', false)
    const desktop = width >= 1024
    assert.equal(await js(visible(sidebarImage)), desktop)
    if (desktop) assert.ok(await js(`(() => {
      const img=${q(sidebarImage)}, r=img.getBoundingClientRect(), toc=document.querySelector('#article-toc-title').closest('nav');
      const aside=toc.parentElement;
      return getComputedStyle(aside).position==='sticky' && getComputedStyle(toc.querySelector('ul')).overflowY==='auto'
        && Math.abs(r.height*1240/1920-r.width)<1 && r.height<=innerHeight-300+1 && r.width<=aside.clientWidth
        && r.top-toc.getBoundingClientRect().bottom>=15;
    })()`), `${width}×${height}: sticky, TOC scroll, height/width, aspect ratio`)
    t.diagnostic(`${width}×${height}: CTA desktop-only, no overflow; desktop sticky/TOC/ratio checked`)
  }
  sidebar = { ...sidebar, linkUrl: null, openInNewTab: false }
  await fetchSidebar()
  assert.ok(await js(`${gone(sidebarLink)} && ${customReady}`))

  const cached = sidebarReads
  await navigate('kedua')
  await wait(`${heading('kedua')} && ${customReady}`)
  await js('history.back()')
  await wait(`${heading(primary)} && ${customReady}`)
  await js('history.forward()')
  await wait(`${heading('kedua')} && ${customReady}`)
  assert.equal(sidebarReads, cached, 'Fresh cache must be shared across slugs and history')
  sidebarStatus = 503
  await fetchSidebar('error')
  assert.ok(await js(customReady), 'Failed refetch retains a successful snapshot')
  const noSnapshot = sidebarReads
  await open(route(primary), heading(primary))
  assert.ok(await js(`${gone(sidebarImage)} && !!${q('#article-toc-title')}`))
  assert.equal(sidebarReads, noSnapshot + 1, 'Failed SSR must not immediately repeat the GET on hydration')
  sidebarStatus = 200
  sidebar = { ...sidebar, image: { ...media, url: `${mediaOrigin}/fixture-sidebar-broken` }, linkUrl: '/artikel/kedua' }
  const configured = sidebarReads
  await open(route(primary), heading(primary))
  await scrollBanner()
  await wait(`${gone(sidebarImage)} && ${gone(sidebarLink)}`, 'Broken configured image must remove its link, not fall back')
  assert.equal(sidebarReads, configured + 1, 'Configured SSR must not refetch on hydration')
  assert.ok(await js(`${state}.data.image.url.endsWith('/fixture-sidebar-broken')`))
  sidebar = { ...sidebar, image: { ...media, url: customUrl } }
  await fetchSidebar()
  await wait(`${customReady} && ${visible(sidebarLink)}`)
  await resize(390)
  await open(route(primary), heading(primary))
  await captureBanner('sidebar-custom-390')
  await identical('sidebar-custom-390', `banner-${primary}-390`)

  async function opensOneTab(selector, keyboard = false) {
    await wait(visible(selector))
    const documentBefore = await js('[location.href, performance.timeOrigin]')
    const before = new Set((await pageTargets()).map(page => page.id))
    await cdp('Page.bringToFront')
    await js(`${q(selector)}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
    if (keyboard) {
      await js(`${q(selector)}.focus({ preventScroll: true })`)
      assert.ok(await js(`document.activeElement === ${q(selector)}`))
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    } else {
      const [x, y] = await js(`(() => {
        const r = ${q(selector)}.getBoundingClientRect()
        return [r.x + r.width / 2, r.y + r.height / 2]
      })()`)
      assert.ok(await js(`${q(selector)}.contains(document.elementFromPoint(${x}, ${y}))`))
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    }
    const destination = origin + internalCta
    const opened = await until(async () => (await pageTargets()).find(page => !before.has(page.id) && page.url === destination), `No new tab for ${destination}`)
    await delay(150)
    const after = await pageTargets()
    assert.equal(after.length, before.size + 1)
    assert.deepEqual(after.filter(page => !before.has(page.id)).map(page => page.id), [opened.id])
    assert.deepEqual(await js('[location.href, performance.timeOrigin]'), documentBefore)
    await cdp('Target.closeTarget', { targetId: opened.id })
  }

  linkedBanners = true
  mobileA = 'a'
  await resize(1440)
  await open(route('mobile-a'), heading('mobile-a'))
  await assertCta(desktopCta, internalCta)
  assert.equal(await js(`document.querySelectorAll(${JSON.stringify(desktopCta)}).length`), 1)
  assert.ok(await js(`!!${q(`${desktop} img[src="/favicon-eth.png"]`)} && !${q(`${desktop} img[src="/favicon-eth.png"]`)}.closest('a')`))
  await opensOneTab(desktopCta)
  for (const [width, height] of [[320, 400], [390, 900], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 480]]) {
    await resize(width, height)
    await scrollBanner()
    await checkLayout(width, height, 'linked-banner', false)
    assert.equal(await js(visible(desktopCta)), width >= 1024)
    assert.equal(await js(visible(imageCta)), width < 1024)
    if (width >= 1024) continue
    await wait(imageReady('a'))
    await assertCta(imageCta, internalCta)
    assert.ok(await js(`(() => {
      const img = ${q(image)}, anchor = img.parentElement, box = img.getBoundingClientRect(), hit = anchor.getBoundingClientRect()
      return box.left === 0 && box.right === document.documentElement.clientWidth
        && box.width === hit.width && box.height === hit.height && box.height >= 44
        && Math.abs(box.height * 480 / 280 - box.width) < 2 && img.alt === 'Gambar mobile A'
    })()`), `${width}: entire uncropped, full-width image is the hit target`)
  }
  await resize(390)
  await captureBanner('banner-mobile-a-linked-390')
  await opensOneTab(imageCta, true)
  mobileA = 'broken'
  await refetchMobile()
  await wait(`${visible(fallbackCta)} && ${gone(imageCta)} && ${gone(image)}`)
  await assertCta(fallbackCta, internalCta)
  await opensOneTab(fallbackCta)
  mobileA = 'updated'
  await refetchMobile()
  await wait(imageReady('updated'))
  await assertCta(imageCta, internalCta)
  assert.ok(await js(gone(fallbackCta)))

  await navigate('mobile-b')
  await wait(heading('mobile-b'))
  await scrollBanner()
  await wait(imageReady('b'))
  await assertCta(desktopCta, defaultWhatsapp)
  assert.ok(await js(`${gone(imageCta)} && !${q(image)}.closest('a,button,[role="button"],[tabindex]') && !${q(image)}.onclick && !${q(image)}.parentElement.onclick`))
  await navigate('kedua')
  await wait(heading('kedua'))
  await assertCta(desktopCta, customWhatsapp)
  await assertCta(fallbackCta, customWhatsapp)
  await navigate(primary)
  await wait(heading(primary))
  await assertCta(desktopCta, defaultWhatsapp)
  await assertCta(fallbackCta, defaultWhatsapp)
  t.diagnostic('Linked desktop/mobile/fallback: real mouse and keyboard activation opens exactly one tab; image recovery and article navigation verified')
  assert.deepEqual(hydrationWarnings, [])
})
