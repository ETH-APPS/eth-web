import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fixtureEmail, fixturePassword, startRmbRateFixture } from './rmb-rate-fixture.mjs'

const rates = ['FCL', 'LCL', 'AIR'].map(service => ({
  service, mode: 'MANUAL', fixedPrice: null, options: [], version: 1, updatedAt: '2026-12-10T00:00:00Z',
}))
let fixture
let cookie

before(async () => {
  fixture = await startRmbRateFixture({
    handleCmsRequest: ({ req, body, send, fail }) => {
      if (req.method === 'GET' && req.url === '/cms/cargo-rates') {
        send(200, { data: rates })
        return true
      }
      const match = req.method === 'PUT' && req.url.match(/^\/cms\/cargo-rates\/(FCL|LCL|AIR)$/)
      if (!match) return false
      const index = rates.findIndex(rate => rate.service === match[1])
      if (body.expectedVersion !== rates[index].version) {
        fail(409, 'CARGO_RATE_VERSION_CONFLICT')
        return true
      }
      rates[index] = { ...rates[index], mode: body.mode, fixedPrice: body.fixedPrice,
        options: body.options, version: rates[index].version + 1 }
      send(200, { data: rates[index] })
      return true
    },
  })
  const login = await fetch(fixture.origin + '/api/auth/login', {
    method: 'POST', headers: { Origin: fixture.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: fixtureEmail, password: fixturePassword }),
  })
  assert.equal(login.status, 200)
  cookie = login.headers.getSetCookie()[0]?.split(';')[0]
  assert.ok(cookie)
})
after(async () => fixture?.stop())

const request = (path, { method = 'GET', body, session = cookie, origin = fixture.origin } = {}) => fetch(fixture.origin + path, {
  method,
  headers: { Origin: origin, ...(session ? { Cookie: session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
})

test('CMS BFF requires a session and same-origin writes', async () => {
  assert.equal((await request('/api/cms/cargo-rates', { session: null })).status, 401)
  const body = { mode: 'FIXED', fixedPrice: 500_000, options: [], expectedVersion: 1 }
  assert.equal((await request('/api/cms/cargo-rates/LCL', { method: 'PUT', body, session: null })).status, 401)
  assert.equal((await request('/api/cms/cargo-rates/LCL', { method: 'PUT', body, origin: 'https://other.test' })).status, 403)
  assert.equal(rates[1].mode, 'MANUAL')
})

test('CMS BFF saves one service without changing the others and forwards conflicts', async () => {
  const initial = await request('/api/cms/cargo-rates')
  assert.equal(initial.status, 200, JSON.stringify(fixture.state.paths))
  assert.equal(initial.headers.get('cache-control'), 'no-store')
  assert.equal((await initial.json()).data.length, 3)
  const body = { mode: 'FIXED', fixedPrice: 500_000, options: [], expectedVersion: 1 }
  const saved = await request('/api/cms/cargo-rates/LCL', { method: 'PUT', body })
  assert.equal(saved.status, 200)
  assert.deepEqual((await saved.json()).data, { ...rates[1] })
  assert.equal(rates[0].mode, 'MANUAL')
  assert.equal(rates[2].mode, 'MANUAL')
  const stale = await request('/api/cms/cargo-rates/LCL', { method: 'PUT', body })
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).data.error.code, 'CARGO_RATE_VERSION_CONFLICT')
  assert.ok(fixture.state.paths.includes('GET /cms/cargo-rates'))
  assert.ok(fixture.state.paths.includes('PUT /cms/cargo-rates/LCL'))
})

test('CMS editor can save a dropdown and remains usable on mobile and desktop', { timeout: 45_000, skip: !process.env.CHROME_BIN }, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'cms-cargo-rate-chrome-'))
  const chrome = spawn(process.env.CHROME_BIN, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
  let ws
  t.after(async () => {
    ws?.close()
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      const exited = once(chrome, 'exit'); chrome.kill(); await exited
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  })
  chrome.stdout.resume()
  let output = ''
  chrome.stderr.on('data', chunk => { output += chunk })
  let debuggerUrl
  for (let i = 0; i < 300; i++) {
    debuggerUrl = output.match(/DevTools listening on (ws:\/\/\S+)/)?.[1]
    if (debuggerUrl) break
    await delay(25)
  }
  assert.ok(debuggerUrl)
  const page = (await (await fetch(`http://${new URL(debuggerUrl).host}/json/list`)).json()).find(item => item.type === 'page')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await once(ws, 'open')
  const pending = new Map()
  let seq = 0
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data)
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
    assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description)
    return result.result.value
  }
  const wait = async expression => {
    for (let i = 0; i < 200; i++) {
      if (await js(expression).catch(() => false)) return
      await delay(30)
    }
    assert.fail(`Timed out: ${expression}`)
  }
  const [name, value] = cookie.split('=')
  await c('Network.setCookie', { name, value, url: fixture.origin })
  await c('Page.navigate', { url: fixture.origin + '/tarif-kargo' })
  await wait(`document.querySelectorAll('section form').length === 3`)
  const air = `document.querySelectorAll('section form')[2]`
  await js(`{const el=${air}.querySelector('select');el.value='DROPDOWN';el.dispatchEvent(new Event('change',{bubbles:true}));}`)
  await wait(`${air}.innerText.includes('Tambah pilihan')`)
  await js(`Array.from(${air}.querySelectorAll('button')).find(button=>button.innerText.includes('Tambah pilihan')).click()`)
  await wait(`${air}.querySelectorAll('input').length === 2`)
  await js(`{const inputs=${air}.querySelectorAll('input'); for(const [el,value] of [[inputs[0],'Baterai'],[inputs[1],'700000']]){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));}}`)
  await js(`${air}.requestSubmit()`)
  await wait(`${air}.innerText.includes('Tarif tersimpan')`)
  assert.equal(rates[2].mode, 'DROPDOWN')
  assert.equal(rates[2].options[0].price, 700_000)

  const out = '/tmp/eth-cargo-rate-artifacts'
  await mkdir(out, { recursive: true })
  const cargoLink = `document.querySelector('nav[aria-label="Navigasi CMS"] a[href="/tarif-kargo"]')`
  const navigationScroll = `${cargoLink}.closest('nav').parentElement`
  for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
    const height = [390, 1280].includes(width) ? 480 : 900
    await c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    if (width < 1024)
      await js(`document.querySelector('button[aria-label="Buka navigasi"]').click()`)
    await wait(`getComputedStyle(${cargoLink}).visibility === 'visible' && ${cargoLink}.getBoundingClientRect().left >= -1`)
    assert.equal(await js(`${cargoLink}.closest('section').querySelector('h2').textContent.trim()`), 'Utama')
    assert.equal(await js(`${cargoLink}.closest('li').previousElementSibling.querySelector('a').getAttribute('href')`), '/kurs')
    assert.equal(await js(`!!${cargoLink}.querySelector('svg.lucide-cuboid')`), true)
    assert.equal(await js(`${cargoLink}.getAttribute('aria-current')`), 'page')
    assert.equal(await js(`${cargoLink}.getBoundingClientRect().right <= innerWidth && ${cargoLink}.scrollWidth <= ${cargoLink}.clientWidth`), true, `Tarif kargo menu overflows at ${width}px`)
    assert.equal(await js(`getComputedStyle(${navigationScroll}).scrollbarWidth`), 'none')
    assert.equal(await js(`getComputedStyle(${navigationScroll}).overflowY`), 'auto')
    assert.ok(await js(`${navigationScroll}.scrollWidth - ${navigationScroll}.clientWidth <= 1`), `Sidebar overflows horizontally at ${width}px`)
    if (height === 480) {
      const { x, y } = await js(`(() => {
        const box = ${navigationScroll}.getBoundingClientRect()
        return { x: Math.floor(box.left + box.width / 2), y: Math.floor(box.top + box.height / 2) }
      })()`)
      await c('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 1000 })
      await wait(`(() => {
        const area = ${navigationScroll}
        const last = area.querySelector('nav > button').getBoundingClientRect()
        return area.scrollTop > 0 && last.bottom <= area.getBoundingClientRect().bottom
      })()`)
      await js(`${navigationScroll}.scrollTop = 0`)
    }
    if (width === 390 || width === 1440) {
      const overflow = await js('document.documentElement.scrollWidth - document.documentElement.clientWidth')
      assert.ok(overflow <= 1, `CMS ${width}px horizontal overflow: ${overflow}`)
      const shot = await c('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      await writeFile(join(out, `cms-${width}.png`), Buffer.from(shot.data, 'base64'))
    }
    if (width < 1024)
      await js(`document.querySelector('button[aria-label="Tutup navigasi"]').click()`)
  }
})
