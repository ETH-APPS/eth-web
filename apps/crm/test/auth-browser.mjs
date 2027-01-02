// Build first. Uses installed Chrome and a fresh profile, never a user's browser.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { password, startCrmFixture } from './auth-fixture.mjs'

if (!process.env.CHROME_BIN) throw new Error('Set CHROME_BIN to an installed Chrome/Chromium executable')
const fixture = await startCrmFixture()
const profile = await mkdtemp(join(tmpdir(), 'crm-auth-chrome-'))
const artifacts = process.env.CRM_BROWSER_ARTIFACTS ?? '/tmp/eth-crm-auth-browser'
await mkdir(artifacts, { recursive: true })
const chrome = spawn(process.env.CHROME_BIN, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let socket
try {
  const timeout = new AbortController()
  const devtools = await Promise.race([
    new Promise((resolve, reject) => {
      let output = ''
      chrome.once('error', reject)
      chrome.stderr.on('data', data => {
        output += data
        const match = output.match(/DevTools listening on (ws:\/\/\S+)/)
        if (match) resolve(`http://${new URL(match[1]).host}`)
      })
    }),
    delay(10000, null, { signal: timeout.signal }).then(() => { throw new Error('Chrome startup timed out') }),
  ]).finally(() => timeout.abort())
  const target = (await (await fetch(devtools + '/json/list')).json()).find(t => t.type === 'page')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let nextId = 0
  const pending = new Map()
  const errors = []
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id) }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text)
  }
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')) }, 10000)
    pending.set(id, ({ result, error }) => { clearTimeout(timer); error ? reject(new Error(error.message)) : resolve(result) })
    socket.send(JSON.stringify({ id, method, params }))
  })
  await cdp('Page.enable')
  await cdp('Runtime.enable')
  const js = async expression => {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? expression)
    return result.result.value
  }
  const wait = async expression => {
    for (let i = 0; i < 150; i++) { if (await js(expression).catch(() => false)) return; await delay(50) }
    throw new Error('Browser assertion timed out: ' + expression + '\n' + await js('document.body.innerText'))
  }
  const open = path => cdp('Page.navigate', { url: fixture.origin + path })
  const fill = async (selector, value) => js(`{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));}`)
  const submit = async kind => {
    await fill('#email', kind + '@example.test')
    await fill('#password', password)
    await js("document.querySelector('button[type=submit]').click()")
  }
  const screenshot = async name => {
    const image = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    await writeFile(join(artifacts, name + '.png'), Buffer.from(image.data, 'base64'))
  }

  await open('/')
  await wait("location.pathname==='/login' && !!document.querySelector('#email')")
  await js("document.querySelector('button[type=submit]').click()")
  await wait("document.body.innerText.includes('Email wajib diisi')")
  assert.equal(await js("document.querySelector('#email').getAttribute('aria-invalid')"), 'true')
  assert.equal(await js("document.querySelector('#password').getAttribute('aria-describedby')"), 'password-error')
  await fill('#password', password)
  await js("document.querySelector('button[aria-controls=password]').focus()")
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 })
  await wait("document.querySelector('#password').type==='text'")
  assert.equal(await js("document.querySelector('#password').value"), password)
  assert.equal(await js("document.querySelector('button[aria-controls=password]').getAttribute('aria-pressed')"), 'true')
  await js("document.querySelector('button[aria-controls=password]').click()")
  await wait("document.querySelector('#password').type==='password'")
  for (const kind of ['customer', 'cms']) {
    await submit(kind)
    await wait("document.querySelector('[role=alert]')?.innerText.includes('tidak memiliki akses CRM')")
    assert.equal(await js('location.pathname'), '/login')
  }
  await open('/login')
  await wait("!!document.querySelector('#email') && !document.querySelector('[role=alert]')")
  assert.equal(await js("document.body.innerText.includes('CRM · Operasional')"), true)
  assert.equal(await js("document.querySelector('button[type=submit]').textContent.trim()"), 'Masuk ke CRM')
  for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await js('document.fonts.ready')
    assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true, 'login overflow at ' + width)
    assert.equal(await js("[...document.querySelectorAll('input,button')].every(e=>e.getBoundingClientRect().height>=44)"), true)
    if ([390, 1440].includes(width)) await screenshot('login-' + width)
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 600, deviceScaleFactor: 1, mobile: false })
  assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true)
  assert.equal(await js("document.querySelector('button[type=submit]').getBoundingClientRect().bottom <= innerHeight"), true, 'login action visible on short laptop')
  await submit('crm')
  await wait("location.pathname==='/' && document.body.innerText.includes('Anda telah masuk ke CRM')")
  assert.equal(await js("document.cookie.includes('eth-crm-session')"), false, 'session must be HttpOnly')
  assert.equal(await js('localStorage.length'), 0)
  for (const width of [320, 390, 768, 1023, 1024, 1280, 1440]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true, 'home overflow at ' + width)
    if ([390, 1440].includes(width)) await screenshot('home-' + width)
  }
  await open('/')
  await wait("location.pathname==='/' && document.body.innerText.includes('Anda telah masuk ke CRM')")
  fixture.control.permissions = ['CMS_ACCESS']
  await open('/')
  await wait("location.pathname==='/login' && !!document.querySelector('#email')")
  assert.equal(await js("document.body.innerText.includes('Anda telah masuk ke CRM')"), false)
  fixture.control.permissions = null
  await submit('admin')
  await wait("location.pathname==='/' && document.body.innerText.includes('Anda telah masuk ke CRM')")
  await js("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Keluar').click()")
  await wait("location.pathname==='/login' && !!document.querySelector('#email')")
  await open('/')
  await wait("location.pathname==='/login' && !!document.querySelector('#email')")
  assert.deepEqual(errors, [])
  console.log('Passed browser login/denial/revocation/logout, password visibility, 7 viewport widths, short laptop, and screenshots: ' + artifacts)
} finally {
  socket?.close()
  if (chrome.exitCode === null && chrome.signalCode === null) { const exited = once(chrome, 'exit'); chrome.kill(); await exited }
  await rm(profile, { recursive: true, force: true })
  await fixture.stop()
}
