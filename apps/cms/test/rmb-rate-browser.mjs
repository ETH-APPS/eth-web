// Optional Chrome smoke for the built CMS. Uses only the loopback fake backend.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fixtureEmail, fixturePassword, startRmbRateFixture } from './rmb-rate-fixture.mjs'

const chromePath = process.env.CHROME_BIN
if (!chromePath) throw new Error('Set CHROME_BIN to the absolute path to Chrome/Chromium')
const artifacts = process.env.RMB_BROWSER_ARTIFACTS ?? join(tmpdir(), 'cms-rmb-rate-artifacts')
const profile = await mkdtemp(join(tmpdir(), 'cms-rmb-chrome-'))
const fixture = await startRmbRateFixture()
const { origin, backendOrigin, state } = fixture
const chrome = spawn(chromePath, [
  '--headless', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] })
const sockets = []

async function devToolsOrigin() {
  let stderr = ''
  const controller = new AbortController()
  return Promise.race([
    new Promise((resolve, reject) => {
      chrome.once('error', reject)
      chrome.stderr.on('data', (chunk) => {
        stderr += chunk
        const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/)
        if (match) resolve(`http://${new URL(match[1]).host}`)
      })
    }),
    delay(10_000, null, { signal: controller.signal }).then(() => { throw new Error('Chrome did not start') }),
  ]).finally(() => controller.abort())
}

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  sockets.push(ws)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let seq = 0
  const pending = new Map()
  const requests = []
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    } else if (message.method === 'Network.requestWillBeSent') {
      requests.push(message.params.request.url)
    }
  }
  function c(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, result => result.error ? reject(new Error(`${method} failed`)) : resolve(result.result))
      ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async function js(expression) {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) throw new Error(`Browser expression failed: ${expression}`)
    return result.result.value
  }
  async function wait(expression) {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (await js(expression).catch(() => false)) return
      await delay(40)
    }
    throw new Error(`Browser condition timed out: ${expression}`)
  }
  await c('Page.enable')
  await c('Network.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  return { c, js, wait, requests }
}

const margin = "document.querySelector('#rmb-margin')"
const save = "document.querySelector('form button[type=submit]')"
const preview = "document.querySelector('output')?.textContent.trim()"
const bodyHas = text => `document.body.innerText.includes(${JSON.stringify(text)})`
const hasMargin = value => `${margin}?.value === ${JSON.stringify(value)}`
const clickText = (tab, text) => tab.js(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}).click()`)
const fill = (tab, element, value) => tab.js(`(()=>{const el=${element};el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}))})()`)
const rate = async () => (await (await fetch(`${backendOrigin}/rmb-rate`)).json()).data
async function waitSaved(tab, value) {
  await tab.wait(`${bodyHas(`Margin tersimpan: ${value}.`)} && ${save}.disabled && !${margin}.readOnly`)
  await tab.wait("[...document.querySelectorAll('[data-sonner-toast][data-type=success]')].some(el => el.textContent.includes('Margin kurs berhasil disimpan.'))")
}

try {
  const devTools = await devToolsOrigin()
  const [target] = (await (await fetch(`${devTools}/json/list`)).json()).filter(t => t.type === 'page')
  const tab = await connect(target)
  await tab.c('Page.navigate', { url: `${origin}/login` })
  await tab.wait("!!document.querySelector('#email')")
  await fill(tab, "document.querySelector('#email')", fixtureEmail)
  await fill(tab, "document.querySelector('#password')", fixturePassword)
  await clickText(tab, 'Masuk')
  await tab.wait("location.pathname === '/dashboard' && !!document.querySelector('a[href=\"/kurs\"]')")
  await tab.c('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await tab.js("document.querySelector('a[href=\"/settings\"]').click()")
  await tab.wait("location.pathname === '/settings' && document.querySelector('h1')?.textContent.trim() === 'Pengaturan'")
  assert.equal(await tab.js(`!${margin}`), true)
  state.getDelay = 400
  await tab.js("document.querySelector('a[href=\"/kurs\"]').click()")
  await tab.wait(bodyHas('Memuat pengaturan kurs'))
  await tab.wait(hasMargin('90'))
  assert.equal(await tab.js("location.pathname === '/kurs' && document.querySelector('a[href=\"/kurs\"][aria-current=\"page\"]')?.textContent.trim() === 'Kurs'"), true)
  state.getDelay = 0
  assert.equal(await tab.js(preview), 'Rp2.931,15')
  assert.equal((await rate()).estimatedRate, '2931.15')
  await fill(tab, margin, '100')
  await tab.wait(`${preview} === 'Rp2.941,15'`)
  state.patchDelay = 400
  await clickText(tab, 'Simpan margin')
  await tab.wait(bodyHas('Menyimpan…'))
  assert.equal(await tab.js(`${margin}.readOnly && ${save}.disabled && !${bodyHas('Margin kurs berhasil disimpan.')}`), true)
  await waitSaved(tab, '100')
  const successToast = '[data-sonner-toast][data-type=success]'
  // Global notifications survive route navigation without a second toaster.
  await tab.js("document.querySelector('a[href=\"/settings\"]').click()")
  await tab.wait("location.pathname === '/settings'")
  assert.equal(await tab.js(`!!document.querySelector('${successToast}') && document.querySelectorAll('[data-sonner-toaster]').length === 1`), true)
  await tab.js("document.querySelector('a[href=\"/kurs\"]').click()")
  await tab.wait(hasMargin('100'))
  await tab.js("document.querySelectorAll('[data-sonner-toast] [data-close-button]').forEach(button => button.click())")
  await tab.wait("!document.querySelector('[data-sonner-toast]:not([data-removed=true])')")
  state.patchDelay = 0
  assert.deepEqual(state.patches.at(-1), { marginRupiah: 100, expectedVersion: 1 })
  await tab.c('Page.reload')
  await tab.wait(hasMargin('100'))
  const signedInState = await tab.js('JSON.stringify([localStorage,sessionStorage,document.cookie,document.documentElement.outerHTML,window.__NUXT__])')
  assert.ok(!signedInState.includes('eth-cms-session='), 'session cookie is not visible to JavaScript')
  for (const secret of state.secrets) assert.ok(!signedInState.includes(secret), 'no credentials exposed while signed in')
  assert.equal((await rate()).estimatedRate, '2941.15')
  assert.equal((await rate()).adminFeeRmb, '50.00')
  console.log('Login → settings → preview 2.931,15 → 2.941,15 → save → reload 100; public fixture 2931.15 → 2941.15; admin fee 50.00')

  await mkdir(artifacts, { recursive: true })
  for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
    await tab.c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const nextMargin = String(state.margin + 1)
    await fill(tab, margin, nextMargin)
    await clickText(tab, 'Simpan margin')
    await waitSaved(tab, nextMargin)
    await tab.wait("!!document.querySelector('[data-sonner-toast][data-front=true][data-mounted=true]')")
    await tab.wait("document.querySelector('[data-sonner-toast][data-front=true]').getBoundingClientRect().top >= 15")
    await delay(450)
    const toastMetrics = await tab.js(`(() => {
      const toast = document.querySelector('[data-sonner-toast][data-front=true]');
      const r = toast.getBoundingClientRect(); const s = getComputedStyle(toast);
      const close = toast.querySelector('[data-close-button]');
      return { rect: { x: r.x, width: r.width }, viewport: innerWidth, contentWidth: document.documentElement.clientWidth,
        centered: Math.abs(r.x + r.width / 2 - document.documentElement.clientWidth / 2) < 1, inside: r.x >= 0 && r.right <= document.documentElement.clientWidth && r.top >= 0 && r.bottom < innerHeight / 2,
        white: s.backgroundColor === 'rgb(255, 255, 255)',
        border: s.borderTopColor, closeSize: [close.clientWidth, close.clientHeight], label: close.getAttribute('aria-label'), position: toast.parentElement.dataset.yPosition + '-' + toast.parentElement.dataset.xPosition };
    })()`)
    assert.equal(toastMetrics.centered, true, `${width}: toast horizontally centered: ${JSON.stringify(toastMetrics)}`)
    assert.equal(toastMetrics.inside, true, `${width}: toast stays at the top inside viewport`)
    assert.equal(toastMetrics.white, true)
    assert.equal(toastMetrics.border, 'rgb(182, 55, 51)')
    assert.deepEqual(toastMetrics.closeSize, [44, 44])
    assert.equal(toastMetrics.label, 'Tutup notifikasi')
    assert.equal(toastMetrics.position, 'top-center')
    await fill(tab, margin, '2147483647')
    await tab.wait(`${preview} === 'Rp2.147.486.488,15'`)
    const metrics = await tab.js(`(() => {
      const panel = document.querySelector('main section');
      const bounds = panel.getBoundingClientRect();
      const overflow = [...panel.querySelectorAll('*')].some(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < bounds.left || r.right > bounds.right || el.scrollWidth > el.clientWidth + 1) && getComputedStyle(el).display !== 'inline';
      });
      return { horizontal: document.documentElement.scrollWidth > innerWidth, overflow,
        hamburger: !!document.querySelector('[aria-label="Buka navigasi"]').getClientRects().length,
        sizes: [...panel.querySelectorAll('button,input')].map(el => [el.offsetWidth,el.offsetHeight]) };
    })()`)
    assert.equal(metrics.horizontal || metrics.overflow, false, JSON.stringify({ width, height, metrics }))
    assert.equal(metrics.hamburger, width < 1024)
    assert.ok(metrics.sizes.every(([w, h]) => w >= 44 && h >= 44))
    await tab.js(`${margin}.focus()`)
    await tab.wait(`document.activeElement === ${margin} && getComputedStyle(${margin}).outlineWidth === '2px'`)
    for (const type of ['keyDown', 'keyUp']) await tab.c('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await tab.wait(`document.activeElement === ${save} && getComputedStyle(${save}).outlineWidth === '2px'`)
    if (width < 1024) {
      await tab.js("document.querySelector('[aria-label=\"Buka navigasi\"]').click()")
      await tab.wait("getComputedStyle(document.querySelector('#cms-sidebar')).visibility === 'visible'")
      await tab.js("document.querySelector('[aria-label=\"Tutup navigasi\"]').click()")
    }
    if ([390, 1440].includes(width)) {
      await fill(tab, margin, '100')
      await tab.js('document.activeElement.blur();window.scrollTo(0,0)')
      await tab.wait(`Math.abs(document.querySelector('#cms-sidebar').getBoundingClientRect().left - ${width >= 1024 ? 0 : -240}) < 1`)
      const heightToCapture = await tab.js('document.documentElement.scrollHeight')
      const image = await tab.c('Page.captureScreenshot', {
        captureBeyondViewport: true, fromSurface: true,
        clip: { x: 0, y: 0, width, height: heightToCapture, scale: 1 },
      })
      await writeFile(join(artifacts, `settings-${width}.png`), Buffer.from(image.data, 'base64'))
    }
    console.log(`${width}×${height}: no overflow, responsive navigation, ≥44 px form controls, Tab/focus OK`)
  }

  for (const invalid of ['', '-1', '1.5', 'NaN', '2147483648']) {
    await fill(tab, margin, invalid)
    await tab.wait(`${margin}.getAttribute('aria-invalid') === 'true' && ${save}.disabled && ${preview} === '—'`)
  }
  await fill(tab, margin, '0')
  await tab.wait(`${preview} === 'Rp2.841,15'`)
  await clickText(tab, 'Simpan margin')
  await waitSaved(tab, '0')
  assert.equal((await rate()).estimatedRate, '2841.15')
  await tab.wait("!document.querySelector('[data-sonner-toast]')")
  console.log('Toast: confirmed result only, route persistence, top-center/white/primary border at all viewports, 44px close and automatic dismissal OK')

  await fill(tab, margin, '105')
  state.failure = 400
  await clickText(tab, 'Simpan margin')
  await tab.wait(bodyHas('API menolak margin ini'))
  await tab.wait("!!document.querySelector('[data-sonner-toast][data-type=error]')")
  assert.equal(await tab.js(hasMargin('105')), true)
  await fill(tab, margin, '106')
  state.failure = 503
  const attempts = state.patches.length
  await clickText(tab, 'Simpan margin')
  await tab.wait(bodyHas('Penyimpanan belum dapat dikonfirmasi'))
  assert.equal(state.patches.length, attempts + 1)
  assert.ok(!await tab.js("document.querySelector('[data-sonner-toast][data-front=true]')?.textContent.includes('berhasil disimpan')"), 'failed save does not produce a success toast')
  assert.equal(await tab.js(`${hasMargin('106')} && ${save}.disabled`), true)
  state.failure = null

  const secondTarget = await (await fetch(`${devTools}/json/new?about:blank`, { method: 'PUT' })).json()
  const other = await connect(secondTarget)
  await other.c('Page.navigate', { url: `${origin}/kurs` })
  await other.wait(hasMargin('0'))
  await fill(other, margin, '120')
  await clickText(other, 'Simpan margin')
  await waitSaved(other, '120')
  await clickText(tab, 'Muat ulang versi server')
  await tab.wait(bodyHas('Versi terbaru dimuat'))
  assert.equal(await tab.js(hasMargin('106')), true)
  // Tab two takes another edit while tab one still has its reviewed version.
  await fill(tab, margin, '130')
  await fill(other, margin, '140')
  await clickText(other, 'Simpan margin')
  await waitSaved(other, '140')
  const staleVersion = state.version - 1
  const getCount = state.paths.filter(p => p === 'GET /cms/rmb-rate').length
  await tab.js("window.dispatchEvent(new Event('visibilitychange'))")
  for (let attempt = 0; attempt < 100 && state.paths.filter(p => p === 'GET /cms/rmb-rate').length === getCount; attempt++) await delay(30)
  assert.ok(state.paths.filter(p => p === 'GET /cms/rmb-rate').length > getCount, 'background refetch occurred')
  await tab.wait(bodyHas('Margin tersimpan: 140'))
  assert.equal(await tab.js(hasMargin('130')), true)
  await clickText(tab, 'Simpan margin')
  await tab.wait(bodyHas('Margin telah diubah oleh staf lain'))
  assert.deepEqual(state.patches.at(-1), { marginRupiah: 130, expectedVersion: staleVersion })
  assert.equal(await tab.js(`${hasMargin('130')} && ${save}.disabled`), true)
  assert.equal(state.margin, 140)
  await clickText(tab, 'Muat ulang versi server')
  await tab.wait(bodyHas('Versi terbaru dimuat'))
  await clickText(tab, 'Simpan margin')
  await waitSaved(tab, '130')
  assert.equal(state.margin, 130)

  for (const [status, newMargin, text] of [['UNAVAILABLE', '150', 'Sumber kurs belum tersedia'], ['EXPIRED', '160', 'tidak dapat dipakai untuk estimasi publik']]) {
    state.sourceStatus = status
    await clickText(tab, 'Muat ulang versi server')
    await tab.wait(bodyHas(text))
    await fill(tab, margin, newMargin)
    await tab.wait(`${preview} === ${JSON.stringify(status === 'UNAVAILABLE' ? '—' : 'Rp3.001,15')}`)
    await clickText(tab, 'Simpan margin')
    await waitSaved(tab, newMargin)
    assert.equal((await fetch(`${backendOrigin}/rmb-rate`)).status, 503)
  }

  state.getFailure = 503
  await tab.c('Page.reload')
  await tab.wait(bodyHas('Pengaturan kurs gagal dimuat'))
  state.getFailure = null
  await clickText(tab, 'Muat ulang versi server')
  await tab.wait(hasMargin('160'))
  state.expiredSession = true
  await fill(tab, margin, '170')
  await clickText(tab, 'Simpan margin')
  await tab.wait(bodyHas('Sesi berakhir'))
  assert.equal(await tab.js(`${hasMargin('170')} && ${save}.disabled`), true)
  await clickText(tab, 'Masuk kembali')
  await tab.wait("location.pathname === '/login'")
  const browserState = await tab.js('JSON.stringify([localStorage,sessionStorage,document.cookie,document.documentElement.outerHTML,window.__NUXT__])')
  for (const secret of state.secrets) assert.ok(!browserState.includes(secret) && !fixture.logs().includes(secret), 'no credentials exposed')
  for (const url of [...tab.requests, ...other.requests]) assert.ok(!/^https?:/.test(url) || new URL(url).origin === origin, 'browser requests stay on the CMS origin')
  assert.ok(state.paths.every(p => /^(?:(?:GET|PATCH) \/cms\/rmb-rate|GET \/(?:auth\/me|rmb-rate)|POST \/auth\/(?:login|logout|refresh))$/.test(p)), 'only fixed fake API routes called')
  console.log('Zero/invalid, 400/503, pending, dirty refetch, two-tab 409/reload, null/expired source, initial GET error, expired session and no provider requests: OK')
  console.log(`Screenshots: ${artifacts}`)
} finally {
  for (const socket of sockets) socket.close()
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exit = once(chrome, 'exit')
    chrome.kill()
    await exit
  }
  await fixture.stop()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
