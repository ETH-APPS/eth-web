import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

async function listening(child, stream, pattern) {
  let output = ''
  child[stream].on('data', chunk => { output += chunk })
  child[stream === 'stdout' ? 'stderr' : 'stdout'].resume()
  for (let i = 0; i < 400; i++) {
    if (child.exitCode !== null) throw new Error(output)
    const value = output.match(pattern)?.[1]
    if (value) return value
    await delay(25)
  }
  throw new Error(`No listening address: ${output}`)
}

test('cargo rate modes calculate correctly and remain usable across viewports', { timeout: 90_000 }, async t => {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to Chrome/Chromium')
  const rates = ['FCL', 'LCL', 'AIR'].map(service => ({
    service, mode: 'MANUAL', fixedPrice: null, options: [], version: 1, updatedAt: '2026-12-10T00:00:00Z',
  }))
  rates[1] = { ...rates[1], mode: 'DROPDOWN', options: [
    { id: 'battery', label: 'Baterai', price: 700_000 },
    { id: 'fabric', label: 'Kain', price: 500_000 },
  ] }
  const api = createServer((req, res) => {
    res.writeHead(req.url === '/cargo-rates' ? 200 : 503, { 'content-type': 'application/json' })
    res.end(JSON.stringify(req.url === '/cargo-rates'
      ? { request_id: 'fixture', data: rates }
      : { request_id: 'fixture', error: { code: 'UNAVAILABLE', message: 'fixture' } }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => api.close())

  const entry = fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))
  const web = spawn(process.execPath, [entry], { env: {
    ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: '0',
    NUXT_API_BASE_URL: `http://127.0.0.1:${api.address().port}`, NUXT_PUBLIC_SITE_URL: 'https://fixture.test',
  }, stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(async () => {
    if (web.exitCode !== null || !web.pid) return
    const exited = once(web, 'exit'); web.kill(); await exited
  })
  const origin = await listening(web, 'stdout', /Listening on (http:\/\/127\.0\.0\.1:\d+)/)

  const profile = await mkdtemp(join(tmpdir(), 'cargo-rate-chrome-'))
  const chrome = spawn(process.env.CHROME_BIN, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
  let ws
  t.after(async () => {
    ws?.close()
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      const exited = once(chrome, 'exit'); chrome.kill(); await exited
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  })
  const debuggerUrl = await listening(chrome, 'stderr', /DevTools listening on (ws:\/\/\S+)/)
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
    for (let i = 0; i < 220; i++) {
      if (await js(expression).catch(() => false)) return
      await delay(30)
    }
    assert.fail(`Timed out: ${expression}`)
  }
  const setValue = async (selector, value, event = 'input') => js(`{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));}`)
  const screenshotDir = process.env.CARGO_RATE_BROWSER_ARTIFACTS ?? '/tmp/eth-cargo-rate-artifacts'
  await import('node:fs/promises').then(fs => fs.mkdir(screenshotDir, { recursive: true }))

  for (const [path, section] of [['/', '#home-cargo-estimator'], ['/calculator', '#calculator-estimator']]) {
    await c('Page.navigate', { url: origin + path })
    await wait(`document.querySelector('${section} select[name="shipping-price-option"]') && document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`)
    for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
      await c('Emulation.setDeviceMetricsOverride', { width, height: width === 1280 ? 600 : 900, deviceScaleFactor: 1, mobile: false })
      await delay(50)
      const overflow = await js(`document.documentElement.scrollWidth - document.documentElement.clientWidth`)
      assert.ok(overflow <= 1, `${path} ${width}px horizontal overflow: ${overflow}`)
      if (width === 390 || width === 1440) {
        await js(`document.querySelector('${section}').scrollIntoView({block:'start'})`)
        await delay(75)
        const shot = await c('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
        await writeFile(join(screenshotDir, `${path === '/' ? 'home' : 'calculator'}-${width}.png`), Buffer.from(shot.data, 'base64'))
      }
    }
    await setValue(`${section} select[name="shipping-price-option"]`, 'fabric', 'change')
    for (const [name, value] of [['length', '100'], ['width', '50'], ['height', '40'], ['weight', '10'], ['box-count', '5']])
      await setValue(`${section} input[name="${name}"]`, value)
    await js(`document.querySelector('${section} form').requestSubmit()`)
    await wait(`document.querySelector('${section} [aria-live="polite"]')?.innerText.includes('500.000')`)
  }

  rates[1] = { ...rates[1], mode: 'FIXED', fixedPrice: 500_000, options: [] }
  await c('Page.navigate', { url: origin + '/calculator' })
  await wait(`document.querySelector('#calculator-estimator-shipping-price[readonly]') && document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`)
  for (const [name, value] of [['length', '100'], ['width', '50'], ['height', '40'], ['weight', '10'], ['box-count', '5']])
    await setValue(`#calculator-estimator input[name="${name}"]`, value)
  await js(`document.querySelector('#calculator-estimator form').requestSubmit()`)
  await wait(`document.querySelector('#calculator-estimator [aria-live="polite"]')?.innerText.includes('500.000')`)

  rates[2] = { ...rates[2], mode: 'FIXED', fixedPrice: 150_000 }
  await c('Page.navigate', { url: origin + '/calculator' })
  await wait(`document.querySelector('#calculator-estimator select[name="cargo-service"]') && document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`)
  await setValue('#calculator-estimator select[name="cargo-service"]', 'Air Cargo', 'change')
  await wait(`document.querySelector('#calculator-estimator-shipping-price[readonly]')`)
  await setValue('#calculator-estimator input[name="weight"]', '10')
  await setValue('#calculator-estimator input[name="box-count"]', '2')
  await js(`document.querySelector('#calculator-estimator form').requestSubmit()`)
  await wait(`document.querySelector('#calculator-estimator [aria-live="polite"]')?.innerText.includes('3.000.000')`)
})
