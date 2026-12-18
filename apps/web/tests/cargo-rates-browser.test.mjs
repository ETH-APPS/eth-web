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
  const captureWhatsapp = async (button) => new URL(await js(`(() => {
    let url;
    const open = window.open;
    try { window.open = value => { url = value; }; ${button}.click(); }
    finally { window.open = open; }
    return url;
  })()`))
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  const setReducedMotion = value => c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
  await setReducedMotion('no-preference')
  const screenshotDir = process.env.CARGO_RATE_BROWSER_ARTIFACTS ?? '/tmp/eth-cargo-rate-artifacts'
  await import('node:fs/promises').then(fs => fs.mkdir(screenshotDir, { recursive: true }))

  for (const [path, section] of [['/', '#home-cargo-estimator'], ['/calculator', '#calculator-estimator']]) {
    await c('Page.navigate', { url: origin + path })
    await wait(`document.querySelector('${section} select[name="shipping-price-option"]') && document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`)
    const cargoSelect = `document.querySelector('${section} select[name="cargo-service"]')`
    const priceSelect = `document.querySelector('${section} select[name="shipping-price-option"]')`
    const actions = `document.querySelector('${section} .result-actions')`
    const reset = `${actions}.querySelector('button[type="button"]')`
    const send = `${actions}.querySelector('button[type="submit"]')`
    const result = `document.querySelector('${section} .result-total-price')`
    const resultPanel = `document.querySelector('${section} .cargo-estimate-result')`
    const reveal = `${resultPanel}?.closest('.height-reveal')`
    const checkReveal = async (direction, duration) => {
      const transition = `(${reveal})?.getAnimations().find(animation => animation.transitionProperty === 'grid-template-rows')`
      await wait(transition + '?.currentTime > 0')
      const frames = await js(`(() => {
        const animation = ${transition};
        const duration = animation.effect.getTiming().duration;
        animation.pause();
        const frames = [0.25, 0.75].map(progress => {
          animation.currentTime = duration * progress;
          const bounds = ${reveal}.getBoundingClientRect();
          return {
            height: bounds.height,
            contentTop: ${resultPanel}.getBoundingClientRect().top - bounds.top,
            actionsTop: ${actions}.getBoundingClientRect().top - bounds.top,
            transform: getComputedStyle(${resultPanel}).transform,
            opacity: getComputedStyle(${resultPanel}).opacity,
          };
        });
        animation.finish();
        return { duration, frames };
      })()`)
      assert.equal(frames.duration, duration)
      const [start, end] = frames.frames
      assert.ok((end.height - start.height) * direction > 1, 'outer height interpolates')
      assert.ok(Math.abs((end.actionsTop - start.actionsTop) - (end.height - start.height)) < 1, 'actions follow the changing height')
      assert.ok(Math.abs(end.contentTop - start.contentTop) < 1, 'result content stays anchored')
      for (const frame of [start, end]) {
        assert.equal(frame.transform, 'none')
        assert.equal(frame.opacity, '1')
      }
    }
    assert.equal(await js(`${send}.disabled && !${result}`), true)
    assert.equal(await js(`${reset}.textContent.trim()`), 'Reset')
    assert.equal(await js(`${cargoSelect}.value`), 'LCL Cargo')
    assert.equal(await js(`${priceSelect}.selectedOptions[0].textContent.trim()`), 'Pilih kategori barang')
    assert.equal(await js(`${priceSelect}.className`), await js(`${cargoSelect}.className`))
    for (const select of [cargoSelect, priceSelect]) {
      await js(`${select}.focus({ preventScroll: true })`)
      await wait(`getComputedStyle(${select}).borderTopColor === 'rgb(182, 55, 51)'`)
      assert.equal(await js(`getComputedStyle(${select}).getPropertyValue('--tw-ring-color').trim()`), 'transparent')
      assert.equal(await js(`getComputedStyle(${select}).outlineStyle`), 'none')
      await js(`${select}.blur()`)
    }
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
    for (const name of ['length', 'width', 'height', 'weight', 'box-count']) {
      const selector = `${section} input[name="${name}"]`
      const input = `document.querySelector(${JSON.stringify(selector)})`
      const allowed = name === 'box-count' ? '1234567890' : '123456789.1'
      const oversized = name === 'box-count' ? '12345678901' : '1234567890.1'
      await setValue(selector, allowed)
      assert.equal(await js(`${input}.value`), allowed)
      await setValue(selector, oversized)
      assert.equal(await js(`${input}.value`), path === '/' ? allowed : oversized, `${path} ${name} digit limit`)
      await setValue(selector, '')
    }
    await setValue(`${section} select[name="shipping-price-option"]`, 'fabric', 'change')
    for (const [name, value] of [['length', '100'], ['width', '50'], ['height', '40'], ['weight', '10'], ['box-count', '5']])
      await setValue(`${section} input[name="${name}"]`, value)
    await wait(`${result}?.innerText.includes('500.000') && !${send}.disabled`)
    assert.equal(await js(`!!${cargoSelect} && ${priceSelect}.value === 'fabric' && !!(${priceSelect}.compareDocumentPosition(${result}) & Node.DOCUMENT_POSITION_FOLLOWING)`), true)
    assert.equal(await js(`${send}.textContent.trim()`), 'Impor Sekarang')
    await checkReveal(1, 500)
    const sendUrl = await captureWhatsapp(send)
    assert.equal(sendUrl.host, 'wa.me')
    const message = sendUrl.searchParams.get('text')
    assert.match(message, /Jenis layanan: LCL Cargo/)
    assert.match(message, /Kategori tarif: Kain/)
    assert.match(message, /100 × 50 × 40 cm/)
    assert.match(message, /Total estimasi biaya: Rp\s*500\.000/)
    for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
      await c('Emulation.setDeviceMetricsOverride', { width, height: width === 1280 ? 600 : 900, deviceScaleFactor: 1, mobile: false })
      const fits = await js(`(() => {
        const bounds = ${actions}.getBoundingClientRect();
        const reset = ${reset}.getBoundingClientRect();
        const send = ${send}.getBoundingClientRect();
        return reset.left >= bounds.left - 1 && reset.right <= send.left && send.right <= bounds.right + 1
          && Math.abs(reset.top - send.top) <= 1 && document.documentElement.scrollWidth <= innerWidth + 1;
      })()`)
      assert.ok(fits, `${path} ${width}px: result actions fit on the same row`)
      if (width === 390 || width === 1440) {
        await js(`${actions}.scrollIntoView({block:'center'})`)
        const shot = await c('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
        await writeFile(join(screenshotDir, `${path === '/' ? 'home' : 'calculator'}-result-${width}.png`), Buffer.from(shot.data, 'base64'))
      }
    }
    await setValue(`${section} input[name="box-count"]`, '1.5')
    await wait(`!${result} && ${send}.disabled`)
    await setReducedMotion('reduce')
    await setValue(`${section} input[name="box-count"]`, '10')
    await wait(`${result}?.innerText.includes('1.000.000') && !${send}.disabled`)
    assert.equal(await js(`getComputedStyle(${reveal}).transitionDuration`), '0s')
    assert.match((await captureWhatsapp(send)).searchParams.get('text'), /Total estimasi biaya: Rp\s*1\.000\.000/)
    await js(`${reset}.click()`)
    await wait(`!${result} && ${send}.disabled && ${priceSelect}?.value === ''`)
    await setReducedMotion('no-preference')
    assert.equal(await js(`${cargoSelect}.value === 'LCL Cargo' && [...document.querySelectorAll('${section} input[type="number"]')].every(input => input.value === '')`), true)
    await setValue(`${section} select[name="shipping-price-option"]`, 'fabric', 'change')
    for (const [name, value] of [['length', '100'], ['width', '50'], ['height', '40'], ['weight', '10'], ['box-count', '5']])
      await setValue(`${section} input[name="${name}"]`, value)
    await wait(`${reveal} && !${reveal}.classList.contains('height-reveal-enter-active')`)
    await js(`${reset}.click()`)
    await wait(`(${reveal})?.classList.contains('height-reveal-leave-active') && ${reveal}.inert && ${send}.disabled && ${priceSelect}.value === ''`)
    await checkReveal(-1, 440)
    await wait(`!${resultPanel}`)
  }

  rates[1] = { ...rates[1], mode: 'FIXED', fixedPrice: 500_000, options: [] }
  await c('Page.navigate', { url: origin + '/calculator' })
  await wait(`document.querySelector('#calculator-estimator-shipping-price[readonly]') && document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`)
  for (const [name, value] of [['length', '100'], ['width', '50'], ['height', '40'], ['weight', '10'], ['box-count', '5']])
    await setValue(`#calculator-estimator input[name="${name}"]`, value)
  await wait(`document.querySelector('#calculator-estimator .result-total-price')?.innerText.includes('500.000')`)

  await setValue('#calculator-estimator select[name="cargo-service"]', 'FCL Cargo', 'change')
  const manualPrice = '#calculator-estimator input[name="shipping-price"]'
  await wait(`!!document.querySelector('${manualPrice}') && !document.querySelector('#calculator-estimator .result-total-price')`)
  await setValue(manualPrice, '600000')
  await wait(`document.querySelector('#calculator-estimator .result-total-price')?.innerText.includes('600.000')`)
  const calculatorService = `document.querySelector('#calculator-estimator select[name="cargo-service"]')`
  const calculatorResult = `document.querySelector('#calculator-estimator .result-total-price')`
  const calculatorReset = `document.querySelector('#calculator-estimator .result-actions button[type="button"]')`
  const calculatorSend = `document.querySelector('#calculator-estimator .result-actions button[type="submit"]')`
  await js(`${calculatorReset}.click()`)
  await wait(`!${calculatorResult} && ${calculatorSend}.disabled`)
  assert.equal(await js(`${calculatorService}.value`), 'FCL Cargo')
  assert.equal(await js(`document.querySelector('${manualPrice}').value`), '')

  rates[2] = { ...rates[2], mode: 'FIXED', fixedPrice: 150_000 }
  await c('Page.navigate', { url: origin + '/calculator' })
  await wait(`document.querySelector('#calculator-estimator select[name="cargo-service"]') && document.querySelector('#__nuxt')?.__vue_app__?.config.globalProperties.$nuxt?.isHydrating === false`)
  await setValue('#calculator-estimator select[name="cargo-service"]', 'Air Cargo', 'change')
  await wait(`document.querySelector('#calculator-estimator-shipping-price[readonly]')`)
  await setValue('#calculator-estimator input[name="weight"]', '10')
  await setValue('#calculator-estimator input[name="box-count"]', '2')
  await wait(`document.querySelector('#calculator-estimator .result-total-price')?.innerText.includes('3.000.000')`)
  const airLink = await captureWhatsapp(calculatorSend)
  const airMessage = airLink.searchParams.get('text')
  assert.match(airMessage, /Total berat: 20 kg/)
  assert.match(airMessage, /Tarif pengiriman: Rp\s*150\.000 \/ kg/)
  assert.match(airMessage, /Total estimasi biaya: Rp\s*3\.000\.000/)
  await js(`${calculatorReset}.click()`)
  await wait(`!${calculatorResult} && ${calculatorSend}.disabled`)
  assert.equal(await js(`${calculatorService}.value`), 'Air Cargo')
  assert.equal(await js(`document.querySelector('#calculator-estimator input[name="weight"]').value`), '')
  assert.equal(await js(`document.querySelector('#calculator-estimator input[name="box-count"]').value`), '')
  assert.equal(await js(`document.querySelector('#calculator-estimator-shipping-price').readOnly`), true)
})
