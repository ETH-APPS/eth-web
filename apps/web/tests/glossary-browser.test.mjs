import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { entry, site, startGlossaryFixture, startGlossaryWeb, target } from './glossary-fixture.mjs'

test('glossary browser: menus, loading, retry, URL history, nullable links and responsive controls', { timeout: 90_000 }, async t => {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN and build web first')
  const api = await startGlossaryFixture()
  t.after(api.stop)
  const web = await startGlossaryWeb(api.backendOrigin)
  t.after(web.stop)
  const disabled = await startGlossaryWeb(api.backendOrigin, false)
  t.after(disabled.stop)
  const profile = await mkdtemp(join(tmpdir(), 'web-glossary-chrome-'))
  const chrome = spawn(process.env.CHROME_BIN, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
  let ws
  t.after(async () => {
    ws?.close()
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      const exit = once(chrome, 'exit')
      chrome.kill()
      await exit
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  })
  chrome.stdout.resume()
  const debuggerUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome did not start')), 8000)
    chrome.once('error', error => { clearTimeout(timer); reject(error) })
    let output = ''
    chrome.stderr.on('data', chunk => {
      output += chunk
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) { clearTimeout(timer); resolve(match[1]) }
    })
  })
  const page = (await (await fetch(`http://${new URL(debuggerUrl).host}/json/list`)).json()).find(tab => tab.type === 'page')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await once(ws, 'open')
  const pending = new Map()
  const warnings = []
  const urls = []
  let seq = 0
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.method === 'Runtime.consoleAPICalled') warnings.push(...msg.params.args.map(a => a.value).filter(v => typeof v === 'string' && /hydration.*mismatch/i.test(v)))
    if (msg.method === 'Network.requestWillBeSent') urls.push(msg.params.request.url)
    pending.get(msg.id)?.(msg)
    pending.delete(msg.id)
  }
  const c = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)) }, 10_000)
    pending.set(id, msg => { clearTimeout(timer); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result) })
    ws.send(JSON.stringify({ id, method, params }))
  })
  const js = async expression => {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true })
    assert.ok(!result.exceptionDetails, `${expression}: ${result.exceptionDetails?.exception?.description}`)
    return result.result.value
  }
  const wait = async expression => {
    for (let i = 0; i < 220; i++) {
      if (await js(expression).catch(() => false)) return
      await delay(30)
    }
    assert.fail(`${expression}\n${await js('document.body.innerText.slice(0, 1800)')}`)
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const has = text => `document.querySelector('main')?.innerText.includes(${JSON.stringify(text)})`
  const click = selector => js(`${q(selector)}.click()`)
  const hydrated = `${q('#__nuxt')}?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`
  const open = async (origin, path, ready) => {
    await c('Page.navigate', { url: origin + path })
    await wait(`location.href === ${JSON.stringify(origin + path)} && ${hydrated} && (${ready})`)
  }
  const viewport = (width, height) => c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const key = async (key, windowsVirtualKeyCode, modifiers = 0) => {
    const params = { key, code: key, windowsVirtualKeyCode, modifiers }
    await c('Input.dispatchKeyEvent', { ...params, type: 'keyDown', text: key === 'Enter' ? '\r' : '' })
    await c('Input.dispatchKeyEvent', { ...params, type: 'keyUp' })
  }
  const input = '#glossary-search'
  const typeSearch = value => js(`{const input=${q(input)}; input.focus(); input.value=${JSON.stringify(value)}; input.dispatchEvent(new Event('input',{bubbles:true}));}`)
  const query = `new URLSearchParams(location.search).get('q')`
  const letterQuery = `new URLSearchParams(location.search).get('letter')`
  const letterIs = value => `location.pathname === '/glossary' && ${letterQuery} === ${JSON.stringify(value)}`
  const search = async value => {
    await typeSearch(value)
    await wait(`${query} === ${JSON.stringify(value || null)}`)
  }
  const nav = '[data-glossary] nav'
  const desktop = '#navigation-trigger-Insights'
  const mobile = 'button[aria-label="Buka menu navigasi"]'
  const mobileInsights = 'button[aria-controls="mobile-insights-menu"]'
  const menuGuide = 'a[href="/cara-import-barang-dari-china"]'
  const menuLink = 'a[href="/glossary"]'
  const footerLink = `#footer ${menuLink}`
  const footerToggle = '[aria-controls="footer-mobile-insight"]'
  const mobileFooterLink = `#footer-mobile-insight ${menuLink}`
  const openFooterInsight = async () => {
    // The footer hydrates on interaction; warm it up as a real pointer would.
    await js(`${q(footerToggle)}.dispatchEvent(new Event('pointerenter', { bubbles: true }))`)
    await wait(`(() => {
      const button = ${q(footerToggle)};
      if (button?.getAttribute('aria-expanded') === 'false') button.click();
      return button?.getAttribute('aria-expanded') === 'true';
    })()`)
  }
  const term = id => `[data-glossary-entry="${id}"]`
  const toggle = '[aria-controls="glossary-extra-c"]'
  await c('Page.enable')
  await c('Network.enable')
  await c('Runtime.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })

  await viewport(1440, 900)
  await open(disabled.origin, '/artikel', `!!${q(desktop)}`)
  assert.equal(await js(`!!${q(footerLink)}`), false)
  await click(desktop)
  await wait(`!!${q(`#navigation-panel-Insights ${menuGuide}`)}`)
  assert.equal(await js(`!!${q(`#navigation-panel-Insights ${menuLink}`)}`), false)
  await viewport(390, 844)
  await click(mobile)
  await wait(`!!${q(mobileInsights)}`)
  await click(mobileInsights)
  await wait(`!!${q(`#mobile-insights-menu ${menuGuide}`)}`)
  assert.equal(await js(`!!${q(`#mobile-insights-menu ${menuLink}`)}`), false)
  assert.deepEqual(api.state.reads, [])

  await open(web.origin, '/artikel', `!!${q(mobile)}`)
  await click(mobile)
  await wait(`!!${q(mobileInsights)}`)
  await click(mobileInsights)
  await wait(`!!${q(`#mobile-insights-menu ${menuLink}`)}`)
  await open(web.origin, '/about-us', `!!${q(footerToggle)}`)
  await openFooterInsight()
  await wait(`${q(footerToggle)}.getAttribute('aria-expanded') === 'true' && ${q(mobileFooterLink)}?.textContent.trim() === 'Kamus Istilah Impor'`)
  await click(mobileFooterLink)
  await wait(`location.pathname === '/glossary' && ${has('32 istilah')}`)
  await viewport(1440, 900)
  await open(web.origin, '/artikel', `!!${q(desktop)}`)
  await wait(`[...document.querySelectorAll(${JSON.stringify(footerLink)})].some(link => link.checkVisibility() && link.textContent.trim() === 'Kamus Istilah Impor')`)
  await click(desktop)
  await wait(`!!${q(`#navigation-panel-Insights ${menuLink}`)}`)
  api.state.mode = 503
  api.state.wait = 800
  await click(`#navigation-panel-Insights ${menuLink}`)
  await wait(`location.pathname === '/glossary' && ${has('Memuat glosarium…')}`)
  await wait(has('Coba lagi'))
  assert.equal(await js(has('Belum ada istilah')), false)
  api.state.wait = 0
  api.state.mode = 200
  await click('[data-glossary] [role="alert"] + button')
  await wait(has('32 istilah'))
  assert.ok(urls.some(url => url === `${web.origin}/api/glossary`))
  assert.equal(await js(`!!${q(`${nav} a[href="/glossary?letter=a"]`)}`), false)
  assert.equal(await js(`!!${q(`${nav} a[href="/glossary?letter=other"]`)}`), true)
  assert.match(await js(`${q(toggle)}.textContent`), /View more \(\+23\)/)
  assert.equal(await js(`${q('#glossary-extra-c')}.inert`), true)
  const counter = '[data-glossary] [role="status"]'
  assert.ok(await js(`${q(`${counter} [aria-hidden="true"]`)}?.offsetWidth > 0`))
  const color = selector => `getComputedStyle(${q(selector)}).color`
  const headingB = color('#glossary-title-b')
  const headingC = color('#glossary-title-c')
  const primary = await js(color('[data-glossary] header h1'))
  const idle = await js(headingB)
  assert.notEqual(idle, primary)
  const move = (x, y) => c('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  const hover = async selector => {
    const [x, y] = await js(`(() => {
      const el = ${q(selector)};
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`)
    await move(x, y)
  }
  await hover(`${term('b')} > span`)
  await wait(`${headingB} === ${JSON.stringify(primary)}`)
  assert.equal(await js(headingC), idle)
  await move(0, 0)
  await wait(`${headingB} === ${JSON.stringify(idle)}`)
  const reads = api.state.reads.length
  await js(`${q(toggle)}.focus()`)
  assert.equal(await js(`document.activeElement === ${q(toggle)}`), true)
  await key('Enter', 13)
  await wait(`!${q('#glossary-extra-c')}.inert`)
  assert.equal(await js(`document.activeElement === ${q(toggle)}`), true)
  await key('Tab', 9, 8)
  await wait(`document.activeElement === ${q(`${term('deep')} a`)} && ${headingC} === ${JSON.stringify(primary)}`)
  await key('Tab', 9)
  await wait(`document.activeElement === ${q(toggle)} && ${headingC} === ${JSON.stringify(idle)}`)
  assert.equal(await js(`!!${q(`${term('cbm')} a, ${term('cbm')} button, ${term('cbm')} [tabindex]`)}`), false)
  await click(`${term('cbm')} > span`)
  assert.equal(await js('location.pathname'), '/glossary')
  await typeSearch('SEA')
  assert.equal(await js(query), null)
  assert.ok(await js(has('32 istilah')))
  await search('SEA FREIGHT')
  await wait(has('3 istilah'))
  assert.ok(await js(`document.activeElement === ${q(input)}`))
  assert.equal(await js(`!!${q(`${counter} [aria-hidden="true"]`)}`), false)
  assert.equal(await js(`document.querySelectorAll('[data-glossary] section').length`), 3)
  await js(`window.glossarySearchBeforeFilter = ${q(input)}`)
  await click(`${nav} a[href^="/glossary?letter=c&"]`)
  await wait(`${letterIs('c')} && ${has('1 istilah')}`)
  assert.ok(await js(`window.glossarySearchBeforeFilter === ${q(input)}`), 'letter filter does not remount the page')
  assert.deepEqual(await js(`[...document.head.querySelectorAll('link[rel="canonical"]')].map(link => link.href)`), [`${site}/glossary`])
  assert.equal(await js(`${q(`${nav} [aria-current="page"]`)}.textContent.trim()`), 'C')
  assert.equal(await js('new URLSearchParams(location.search).get("q")'), 'SEA FREIGHT')
  await click('[data-glossary] header a')
  await wait(`${letterIs(null)} && ${has('3 istilah')}`)
  await js('history.back()')
  await wait(`${letterIs('c')} && ${has('1 istilah')}`)
  await js('history.forward()')
  await wait(`${letterIs(null)} && ${has('3 istilah')}`)
  await search('Contoh')
  await wait(`${q(toggle)}?.getAttribute('aria-expanded') === 'false' && ${has('25 istilah')}`)
  assert.equal(api.state.reads.length, reads)
  await c('Page.reload')
  await wait(`${hydrated} && ${q(input)}?.value === 'Contoh' && ${has('25 istilah')}`)
  await typeSearch('unknown')
  await search('')
  await wait(`location.pathname === '/glossary' && ${has('32 istilah')} && !!${q('#glossary-title-b')}`)
  await delay(350)
  assert.equal(await js(query), null)
  assert.ok(await js(`document.activeElement === ${q(input)}`))

  await click(`${nav} a[href="/glossary?letter=c"]`)
  await wait(`${letterIs('c')} && ${has('28 istilah')}`)
  await search('SEA FREIGHT')
  await wait(has('1 istilah'))
  await search('')
  await wait(`${letterIs(null)} && ${has('32 istilah')} && !!${q('#glossary-title-b')}`)

  const artifacts = process.env.GLOSSARY_BROWSER_ARTIFACTS ?? join(tmpdir(), 'web-glossary-artifacts')
  await mkdir(artifacts, { recursive: true })
  const shot = async file => writeFile(join(artifacts, file), Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
    await viewport(width, height)
    await wait(`innerWidth === ${width}`)
    assert.equal(await js(`${q(mobile)}.checkVisibility()`), width < 1024)
    await js('window.scrollTo(0,0)')
    if (width === 390 || width === 1440) await shot(`glossary-${width}.png`)
    await click(toggle)
    await wait(`!${q('#glossary-extra-c')}.inert`)
    const overflow = await js(`(() => {
      const vw = document.documentElement.clientWidth;
      const outside = [...document.querySelectorAll('[data-glossary] input,[data-glossary] button,[data-glossary] nav a,[data-glossary-entry]')].filter(el => {
        const r = el.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > vw + 1 || el.scrollWidth > el.clientWidth + 1);
      }).map(el => el.textContent.slice(0,40));
      return { scroll: document.documentElement.scrollWidth, vw, outside };
    })()`)
    assert.ok(overflow.scroll <= overflow.vw && !overflow.outside.length, `${width} root: ${JSON.stringify(overflow)}`)
    if (width < 1024) await openFooterInsight()
    assert.ok(await js(`[...document.querySelectorAll(${JSON.stringify(footerLink)})].some(link => { const r = link.getBoundingClientRect(); return link.checkVisibility() && r.width > 0 && r.left >= 0 && r.right <= document.documentElement.clientWidth })`), `${width}: footer link overflow`)
    if (width < 1024)
      assert.ok(await js(`[...document.querySelectorAll('${nav} a,[data-glossary] button,[data-glossary-entry] a')].every(e => !e.checkVisibility() || e.offsetHeight >= 44 && e.offsetWidth >= 44)`), `${width}: touch controls`)
    await click(`${nav} a[href="/glossary?letter=c"]`)
    await wait(`${letterIs('c')} && ${has('28 istilah')}`)
    assert.ok(await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), `${width} letter overflow`)
    if (width === 390 || width === 1440) { await js('window.scrollTo(0,0)'); await shot(`glossary-letter-${width}.png`) }
    await click('[data-glossary] header a')
    await wait(`${letterIs(null)} && ${q(toggle)}?.getAttribute('aria-expanded') === 'false'`)
    t.diagnostic(`${width}×${height}: root, letter, long term, controls and navbar OK`)
  }

  api.state.entries = [entry('same', 'CBM', 'C')]
  for (const article of [null, target, null]) {
    api.state.entries[0].article = article
    await c('Page.reload')
    await wait(`${hydrated} && ${q(term('same'))}?.textContent.includes('CBM') && ${article ? '!!' : '!'}${q(`${term('same')} a`)}`)
    if (article) {
      assert.deepEqual(await js(`Array.from(${q(`${term('same')} a`)}.childNodes, node => [node.nodeType, node.textContent])`), [[3, 'CBM']])
      const icon = `${term('same')} .lucide-file-text`
      await hover(icon)
      const point = await js(`(() => {
        const r = ${q(icon)}.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        return { x, y, link: !!document.elementFromPoint(x, y)?.closest('a') };
      })()`)
      assert.equal(point.link, false)
      for (const type of ['mousePressed', 'mouseReleased']) {
        await c('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 })
      }
      assert.equal(await js('location.pathname'), '/glossary')
      await click(`${term('same')} a`)
      await wait(`location.pathname === '/artikel/panduan-sea-freight' && ${has('Isi artikel tujuan.')}`)
      await js('history.back()')
      await wait(`location.pathname === '/glossary' && ${hydrated}`)
    }
  }
  api.state.mode = 503
  await open(web.origin, '/glossary?letter=c', has('Coba lagi'))
  api.state.mode = 200
  await click('[data-glossary] [role="alert"] + button')
  await wait(`!!${q(term('same'))} && ${has('1 istilah')}`)
  assert.ok(api.state.reads.every(path => path === '/glossary'))
  assert.deepEqual(warnings, [])
  t.diagnostic(`Screenshots: ${artifacts}`)
})