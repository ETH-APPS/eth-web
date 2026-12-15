import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { listening, startFixtureWeb } from './ducking-fixture-web.mjs'

test('Home uses a fresh CAPTCHA for keyword operations only, across viewports', { timeout: 90_000 }, async t => {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to Chrome/Chromium')
  const origin = await startFixtureWeb(t)
  const profile = await mkdtemp(join(tmpdir(), 'ducking-chrome-'))
  const chrome = spawn(process.env.CHROME_BIN, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
  let socket
  t.after(async () => {
    socket?.close()
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const exiting = once(chrome, 'exit')
      chrome.kill()
      await exiting
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  })
  const browser = await listening(chrome, 'stderr', /DevTools listening on (ws:\/\/\S+)/)
  const [page] = await (await fetch(`http://${new URL(browser).host}/json/list`)).json()
  socket = new WebSocket(page.webSocketDebuggerUrl)
  await once(socket, 'open')
  const waiting = new Map()
  let sequence = 0
  const c = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method} timed out`)) }, 10_000)
    waiting.set(id, message => {
      clearTimeout(timer)
      if (message.error) reject(new Error(message.error.message))
      else resolve(message.result)
    })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const script = `window.grecaptcha = {
    ready: callback => callback(),
    execute: (key, { action }) => {
      window.fixtureCalls.push({ key, action });
      const number = window.fixtureCalls.length;
      if (window.fixtureMode === 'defer') return new Promise(resolve => { window.finishCaptcha = () => resolve('fixture-token-' + number); });
      if (window.fixtureMode === 'empty') return Promise.resolve('');
      if (window.fixtureMode === 'reject') return Promise.resolve('fixture-rejected');
      if (window.fixtureMode === 'reject-once' && !window.fixtureRejectedOnce) {
        window.fixtureRejectedOnce = true;
        return Promise.resolve('fixture-rejected');
      }
      if (window.fixtureMode === 'unavailable') return Promise.resolve('fixture-unavailable');
      return Promise.resolve('fixture-token-' + number);
    },
  };`
  let loads = 0
  let scriptFailed = false
  const requests = []
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) {
      waiting.get(message.id)?.(message)
      waiting.delete(message.id)
    }
    if (message.method !== 'Fetch.requestPaused') return
    const { requestId, request } = message.params
    const url = new URL(request.url)
    let handling
    if (url.origin === origin) {
      if (url.pathname.startsWith('/api/products/')) requests.push(url.pathname)
      handling = c('Fetch.continueRequest', { requestId })
    }
    else if (url.hostname === 'www.google.com' && url.pathname === '/recaptcha/api.js' && url.searchParams.get('render') === 'fixture-site-key') {
      loads++
      if (!scriptFailed) {
        scriptFailed = true
        handling = c('Fetch.failRequest', { requestId, errorReason: 'Failed' })
      }
      else {
        handling = c('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(script).toString('base64') })
      }
    }
    else if (url.hostname === 'fixture.invalid') {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="lightgray"/></svg>'
      handling = c('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'image/svg+xml' }], body: Buffer.from(svg).toString('base64') })
    }
    else handling = c('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
    handling.catch(() => {})
  }
  const js = async expression => {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true })
    assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description)
    return result.result.value
  }
  const wait = async expression => {
    for (let i = 0; i < 250; i++) {
      if (await js(expression)) return
      await delay(25)
    }
    const state = await js(`({ calls: window.fixtureCalls?.length, alert: document.querySelector('#sourcing [role="alert"]')?.textContent.trim(), busy: document.querySelector('#sourcing [aria-busy]')?.getAttribute('aria-busy') })`)
    assert.fail(`Timed out: ${expression}; state: ${JSON.stringify({ ...state, loads, requests })}`)
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const input = q('#product-search')
  const submit = q('#sourcing form button[type="submit"]')
  const retry = `${q('#sourcing [role="alert"]')}?.parentElement.querySelector('button')`
  const alert = text => wait(`${q('#sourcing [role="alert"]')}?.textContent.includes(${JSON.stringify(text)})`)
  const product = title => wait(`${q('#sourcing-products')}?.textContent.includes(${JSON.stringify(title)})`)
  const setKeyword = value => js(`{ const input = ${input}; input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('input', { bubbles: true })); }`)
  const enter = async () => {
    await c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  }
  const tap = async element => {
    const { x, y } = await js(`(() => { const el = ${element}; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`)
    await c('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await c('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const market = async label => {
    const button = q('#product-marketplace')
    await js(`${button}.focus()`)
    await enter()
    await js(`[...document.querySelectorAll('#product-marketplace-options button')].find(el => el.textContent.trim() === '${label}').focus()`)
    await enter()
  }

  await c('Fetch.enable', { patterns: [{}] })
  await c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  // Set the initial viewport before navigating and activating lazy hydration.
  await c('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
  await c('Page.navigate', { url: `${origin}/#sourcing` })
  await product('Fixture Top List')
  await js('window.fixtureCalls = []; window.fixtureMode = "";')
  for (let i = 0; i < 250 && loads < 1; i++) await delay(25)
  assert.equal(loads, 1)
  const artifacts = process.env.DUCKING_BROWSER_ARTIFACTS ?? join(tmpdir(), 'eth-ducking-captcha-artifacts')
  await mkdir(artifacts, { recursive: true })
  for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
    await c('Emulation.setDeviceMetricsOverride', { width, height: width === 1280 ? 650 : 844, deviceScaleFactor: 1, mobile: false })
    const layout = await js(`(() => {
      const w = document.documentElement.clientWidth;
      const form = ${q('#sourcing form')};
      const fits = el => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= w + 1 && r.width > 0; };
      return { width: innerWidth, overflow: document.documentElement.scrollWidth - w,
        fits: [form, ${input}, ${submit}, ${q('#sourcing-products')}].every(fits),
        controls: [${q('#product-marketplace')}, ${input}, ${submit}].every(el => el.getBoundingClientRect().height >= 44),
        desktopNav: ${q('header nav')}.checkVisibility(),
      };
    })()`)
    assert.deepEqual(layout, { width, overflow: 0, fits: true, controls: true, desktopNav: width >= 1024 })
    await js(`${input}.focus()`)
    assert.equal(await js(`document.activeElement === ${input}`), true)
    if (width === 390 || width === 1440) {
      await js(`${q('#sourcing')}.scrollIntoView({ block: 'start' })`)
      const shot = await c('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      await writeFile(join(artifacts, `sourcing-${width}.png`), Buffer.from(shot.data, 'base64'))
    }
  }
  await c('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false })
  await c('Emulation.setTouchEmulationEnabled', { enabled: true })
  assert.deepEqual(requests, ['/api/products/toplist'])
  await setKeyword('sepatu')
  await js(`${input}.focus()`)
  await enter()
  await product('Fixture 1688 1')
  await tap(submit)
  await product('Fixture 1688 2')
  await market('Alibaba')
  assert.equal(await js('fixtureCalls.length'), 2)
  await market('Taobao')
  await product('Fixture taobao 3')
  await tap(q('#sourcing aside button'))
  await tap(q('#category-keywords button'))
  await product('Fixture taobao 4')
  await js('window.fixtureMode = "reject-once"; window.fixtureRejectedOnce = false; document.documentElement.dataset.fixturePage = "same-page"')
  const beforeRecovery = requests.filter(path => path.endsWith('/search')).length
  await tap(submit)
  await product('Fixture taobao 6')
  assert.equal(requests.filter(path => path.endsWith('/search')).length, beforeRecovery + 2)
  assert.equal(await js('document.documentElement.dataset.fixturePage'), 'same-page')
  for (const [mode, message] of [['empty', 'Verifikasi keamanan sedang tidak tersedia'], ['reject', 'Verifikasi keamanan tidak berhasil'], ['unavailable', 'Verifikasi keamanan sedang tidak tersedia']]) {
    await js(`window.fixtureMode = '${mode}'`)
    await tap(submit)
    await alert(message)
  }
  const beforeAbort = requests.filter(path => path.endsWith('/search')).length
  assert.equal(beforeAbort, 9)
  await js('window.fixtureMode = "defer"')
  await tap(retry)
  await wait('!!window.finishCaptcha')
  await setKeyword('')
  await tap(submit)
  await product('Fixture Top List')
  await js('window.finishCaptcha()')
  await delay(100)
  assert.equal(requests.filter(path => path.endsWith('/search')).length, beforeAbort)
  assert.equal(loads, 2)
  assert.deepEqual(await js('window.fixtureCalls'), Array.from({ length: 11 }, () => ({ key: 'fixture-site-key', action: 'product_search' })))
})
