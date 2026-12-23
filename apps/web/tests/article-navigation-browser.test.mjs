import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const site = 'https://web-fixture.test'
const primary = 'delivery-order-artinya'
const slugs = [primary, 'kedua', 'api-error', 'hilang']
const route = slug => `/artikel/${slug}`
const cover = { id: 'cover', url: '/favicon-eth.png', width: 512, height: 512 }
const author = { id: 'author', name: 'Penulis Uji', slug: 'penulis', jobTitle: 'Editor', bio: 'Profil penulis.', linkedinUrl: '' }
const cards = slugs.map(slug => ({
  id: slug, slug, title: `Artikel ${slug}`, metaDescription: 'Ringkasan fixture',
  publishedAt: '2025-01-01T16:59:00Z', updatedAt: slug === 'kedua' ? '2025-01-01T16:59:30Z' : '2025-01-01T17:00:00Z',
  cover, coverImageAlt: 'Sampul fixture', tags: slug === 'kedua' ? [{ id: 'logistik', name: 'logistik', slug: 'logistik' }] : [], author,
  category: { id: 'logistik', slug: 'logistik', name: 'Logistik' },
}))
const catalog = { items: cards, pagination: { page: 1, limit: 100, total: cards.length, totalPages: 1 } }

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
  let fail = true
  let failPrimary = false
  let authorAvatarUrl = cover.url
  const api = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://fixture.test')
    const send = (data, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ data }))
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
      bodyHtml: `<h2>Pengantar</h2><p>Isi ${slug}.</p>`,
      banner: { id: 'banner', title: 'Banner', description: 'Deskripsi banner', image: cover },
      faq: slug === primary ? {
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
  const [target] = (await (await fetch(`http://${new URL(debuggerUrl).host}/json/list`)).json()).filter(target => target.type === 'page')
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
  assert.deepEqual(hydrationWarnings, [])
})
