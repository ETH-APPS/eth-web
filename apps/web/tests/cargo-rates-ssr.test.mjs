import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const base = { fixedPrice: null, options: [], version: 1, updatedAt: '2026-12-10T00:00:00.000Z' }
const rates = ['FCL', 'LCL', 'AIR'].map(service => ({ ...base, service, mode: 'MANUAL' }))

test('home and calculator render the CMS selected input, fixed, and dropdown modes', { timeout: 45_000 }, async t => {
  const requests = []
  const api = createServer((req, res) => {
    requests.push({ path: req.url, authorization: req.headers.authorization, cookie: req.headers.cookie })
    if (req.url === '/cargo-rates') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ request_id: 'fixture', data: rates }))
      return
    }
    res.writeHead(503, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ request_id: 'fixture', error: { code: 'UNAVAILABLE', message: 'fixture' } }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => api.close())

  const entry = fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))
  const web = spawn(process.execPath, [entry], {
    env: { ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: '0',
      NUXT_API_BASE_URL: `http://127.0.0.1:${api.address().port}`, NUXT_PUBLIC_SITE_URL: 'https://fixture.test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(async () => {
    if (web.exitCode !== null || !web.pid) return
    const done = once(web, 'exit')
    web.kill()
    await done
  })
  let output = ''
  web.stdout.on('data', chunk => { output += chunk })
  web.stderr.resume()
  let origin
  for (let i = 0; i < 200; i++) {
    origin = output.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
    if (origin) break
    await delay(25)
  }
  assert.ok(origin, 'web server started')

  for (const path of ['/', '/calculator']) {
    let response = await fetch(origin + path)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    let html = await response.text()
    assert.match(html, /Masukkan harga pengiriman/)

    rates[1] = { ...rates[1], mode: 'FIXED', fixedPrice: 500_000, version: 2 }
    response = await fetch(origin + path)
    html = await response.text()
    assert.match(html, /Rp(?:\s|&nbsp;|&#160;)*500\.000/, html.slice(html.indexOf('shipping-price') - 300, html.indexOf('shipping-price') + 700))
    assert.doesNotMatch(html, /Masukkan harga pengiriman/)

    rates[1] = { ...rates[1], mode: 'DROPDOWN', fixedPrice: null, version: 3,
      options: [{ id: 'battery', label: 'Baterai', price: 700_000 }, { id: 'fabric', label: 'Kain', price: 500_000 }] }
    response = await fetch(origin + path)
    html = await response.text()
    assert.match(html, /Baterai — Rp(?:\s|&nbsp;|&#160;)*700\.000/)
    assert.match(html, /Kain — Rp(?:\s|&nbsp;|&#160;)*500\.000/)
    rates[1] = { ...base, service: 'LCL', mode: 'MANUAL' }
  }

  const proxy = await fetch(origin + '/api/cargo-rates?url=https://ignored.test', {
    headers: { authorization: 'Bearer browser-secret', cookie: 'secret=browser' },
  })
  assert.equal(proxy.status, 200)
  assert.equal(proxy.headers.get('cache-control'), 'no-store')
  assert.equal((await proxy.json()).data.length, 3)
  assert.ok(requests.filter(req => req.path === '/cargo-rates').every(req => !req.authorization && !req.cookie))
})
