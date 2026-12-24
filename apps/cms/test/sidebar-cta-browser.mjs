// Run after building CMS; requires Chrome/Chromium, no browser test dependencies.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { avatarPng, fixtureEmail, fixturePassword, startSidebarCtaFixture } from './sidebar-cta-fixture.mjs'

const chromePath = process.env.CHROME_BIN
if (!chromePath) throw new Error('Set CHROME_BIN to Chrome/Chromium')
const artifacts = process.env.SIDEBAR_CTA_BROWSER_ARTIFACTS ?? join(tmpdir(), 'cms-sidebar-cta-artifacts')
const profile = await mkdtemp(join(tmpdir(), 'cms-sidebar-cta-chrome-'))
const fixture = await startSidebarCtaFixture()
const { origin, writes, settings, scenario } = fixture
const chrome = spawn(chromePath, ['--headless', '--hide-scrollbars', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let ws
try {
  const devTools = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chrome did not start')), 10_000)
    chrome.once('error', error => { clearTimeout(timeout); reject(error) })
    chrome.stderr.on('data', chunk => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) { clearTimeout(timeout); resolve(`http://${new URL(match[1]).host}`) }
    })
  })
  const [target] = (await (await fetch(`${devTools}/json/list`)).json()).filter(t => t.type === 'page')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await once(ws, 'open')
  let seq = 0
  let accept = false
  const confirms = []
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    } else if (message.method === 'Page.javascriptDialogOpening') {
      confirms.push(message.params.message)
      void c('Page.handleJavaScriptDialog', { accept })
    }
  }
  function c(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, message => message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result))
      ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async function js(expression) {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true, userGesture: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(`Browser evaluation failed: ${expression}: ${result.exceptionDetails.exception?.description}`)
    return result.result.value
  }
  async function wait(expression) {
    for (let i = 0; i < 160; i++) {
      if (await js(expression).catch(() => false)) return
      await delay(40)
    }
    throw new Error(`Timed out: ${expression}\n${await js('location.pathname + "\\n" + document.body.innerText.slice(-2000)')}`)
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const text = value => `document.body.innerText.includes(${JSON.stringify(value)})`
  const button = name => `[...document.querySelectorAll('button')].find(e=>e.getClientRects().length && e.textContent.trim()===${JSON.stringify(name)})`
  const click = async name => { await wait(`!!${button(name)}`); await js(`${button(name)}.click(); true`) }
  const fill = (selector, value) => js(`{ const el = ${q(selector)}; el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', {bubbles:true})); }`)
  const viewport = async (width, height) => {
    await c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await wait(`innerWidth === ${width} && innerHeight === ${height}`)
    await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
  }
  const navigate = path => c('Page.navigate', { url: origin + path })
  const shot = async (name, clip) => {
    await mkdir(artifacts, { recursive: true })
    const { data } = await c('Page.captureScreenshot', { format: 'png', clip })
    await writeFile(join(artifacts, `${name}.png`), Buffer.from(data, 'base64'))
  }
  const path = '/articles/sidebar-cta'
  const alt = '#sidebar-image-alt'
  const link = '#sidebar-link'
  const picker = '#sidebar-image-picker'
  const cancel = '#sidebar-image-cancel'
  const filename = '#sidebar-filename'
  const preview = '[aria-labelledby="sidebar-preview-heading"] img'
  const submit = 'form button[type=submit]'
  const src = () => js(`${q(preview)}?.src`)
  const blobAlive = url => js(`fetch(${JSON.stringify(url)}).then(r=>r.ok,()=>false)`)
  const pick = (name, type = 'image/png', bytes = `Uint8Array.from(atob('${avatarPng.toString('base64')}'),c=>c.charCodeAt(0))`) => js(`{
    const e=${q('#sidebar-image')}; const dt=new DataTransfer();
    if (${JSON.stringify(name)}!==null) dt.items.add(new File([${bytes}],${JSON.stringify(name)},{type:${JSON.stringify(type)}}));
    e.files=dt.files; e.dispatchEvent(new Event('change',{bubbles:true}));
  }`)
  const version = n => wait(text(`Versi ${n}`))
  const open = async () => { await navigate(path); await wait(`location.pathname === '${path}'`) }
  const dashboard = () => js(`${q('nav[aria-label="Breadcrumb"] a')}.click()`)
  const save = () => click('Simpan perubahan')
  const setServerImage = () => {
    settings.version++
    settings.image = { ...settings.image, id: `other-${settings.version}`, url: `${origin}/logo.png?other=${settings.version}` }
    settings.imageAlt = `Editor lain ${settings.version}`
  }

  await c('Page.enable')
  await viewport(1440, 900)
  await navigate('/login')
  await wait(`!!${q('#email')}`)
  await fill('#email', fixtureEmail)
  await fill('#password', fixturePassword)
  await click('Masuk')
  await wait("location.pathname === '/dashboard'")
  scenario.get = 'slow'
  await js(`${q(`a[href="${path}"]`)}.click()`)
  await wait(text('Memuat pengaturan CTA sidebar'))
  assert.ok(await js(`!${q(submit)} && !${text('Belum dikonfigurasi')}`))
  await wait(text('Belum dikonfigurasi'))
  scenario.get = 404
  await c('Page.reload')
  await wait(text('Pengaturan tidak dapat dimuat'))
  assert.ok(await js(`!${q(submit)}`))
  scenario.get = 'malformed'
  await click('Muat ulang pengaturan')
  await wait(text('Pengaturan tidak dapat dimuat'))
  assert.ok(await js(`!${q(submit)} && !${text('Belum dikonfigurasi')}`))
  scenario.get = null
  await click('Muat ulang pengaturan')
  await version(0)
  await fill(alt, ' ')
  await save()
  await wait(`document.activeElement === ${q(picker)}`)
  assert.deepEqual(await js(`(() => {
    const label = ${q(picker)}.firstElementChild;
    const style = getComputedStyle(label);
    return [label.textContent.trim(), label.offsetHeight, style.backgroundColor, style.borderTopWidth, style.fontSize, style.fontWeight, style.color];
  })()`), ['Pilih file', 36, 'rgba(0, 0, 0, 0)', '1px', '12px', '500', 'rgb(150, 35, 34)'])
  assert.ok(await js(text('Teks alternatif wajib diisi')))
  assert.equal(await js(`${q(filename)}.textContent`), 'Belum ada file')
  assert.ok(await js(`!${q('form select')} && !${q(cancel)} && ${q('#sidebar-image')}.hidden`))
  assert.ok(await js(`(() => {
    let opened = false;
    ${q('#sidebar-image')}.addEventListener('click', event => { event.preventDefault(); opened = true }, { once: true });
    ${q(picker)}.click();
    return opened;
  })()`))
  await pick('first.png')
  assert.equal(await js(`${q(filename)}.textContent`), 'first.png')
  const first = await src()
  assert.ok(await blobAlive(first))
  for (const [name, type, bytes] of [['wrong.gif', 'image/gif'], ['empty.png', 'image/png', 'new Uint8Array()'], ['large.png', 'image/png', 'new Uint8Array(5*1024*1024+1)'], [null]]) {
    await pick(name, type, bytes)
    assert.equal(await src(), first)
    assert.equal(await js(`${q(filename)}.textContent`), 'first.png')
  }
  await fill(alt, '  Konsultasi impor  ')
  assert.equal(writes.length, 0)
  scenario.delay = 500
  await js(`${q(submit)}.click(); ${q(submit)}.click()`)
  await wait(text('Menyimpan…'))
  await dashboard()
  assert.equal(await js('location.pathname'), path)
  await version(1)
  scenario.delay = 0
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0].fields, { version: '0', imageAlt: 'Konsultasi impor', linkUrl: '', openInNewTab: 'false' })
  assert.equal(await blobAlive(first), false)
  assert.equal(await src(), settings.image.url)
  await dashboard()
  await wait("location.pathname === '/dashboard'")
  await js(`${q(`a[href="${path}"]`)}.click()`)
  await version(1)
  assert.equal(await js(`${q(alt)}.value`), 'Konsultasi impor')

  await pick('candidate.png')
  const candidate = await src()
  await pick('replacement.png')
  assert.equal(await blobAlive(candidate), false)
  const replacement = await src()
  assert.equal(await js(`${q(filename)}.textContent`), 'replacement.png')
  assert.equal(await js(`${q(cancel)}.getAttribute('aria-label')`), 'Batalkan penggantian gambar')
  await js(`${q(cancel)}.click()`)
  assert.equal(await js(`document.activeElement.id`), 'sidebar-image-picker')
  assert.equal(await js(`${q(filename)}.textContent`), 'Belum ada file')
  assert.ok(await js(`!${q(cancel)}`))
  assert.equal(await blobAlive(replacement), false)
  assert.equal(await src(), settings.image.url)
  await fill(alt, 'Alt saja')
  await save()
  await version(2)
  assert.equal(writes.at(-1).bytes, null)
  for (const invalid of ['//example.test', 'javascript:alert(1)', 'https:///example.test', 'https://[broken', '/path%zz', '/back\\slash', '/with space', 'https://example.test/' + 'a'.repeat(2048)]) {
    await fill(link, invalid)
    await save()
    assert.ok(await js(`!!${q('#sidebar-link-error')}`), invalid)
  }
  assert.equal(writes.length, 2)
  await fill(link, ' /layanan?from=cta#kontak ')
  await save()
  await version(3)
  assert.equal(writes.at(-1).fields.openInNewTab, 'true')
  await fill(link, 'https://wa.me/62123?text=Halo%20ETH')
  await pick('new.png')
  const finalReplacement = await src()
  await save()
  await version(4)
  assert.equal(writes.at(-1).fields.openInNewTab, 'true')
  assert.ok(writes.at(-1).bytes)
  assert.equal(await blobAlive(finalReplacement), false)
  await fill(link, '')
  await save()
  await version(5)
  assert.equal(writes.at(-1).fields.linkUrl, '')
  assert.equal(writes.at(-1).fields.openInNewTab, 'false')
  assert.ok(await js(`!${text('Tujuan:')} && !${q('form select')}`))

  await fill(alt, 'Pekerjaan editor pertama')
  await pick(`${'gambar'.repeat(32)}.png`)
  const local = await src()
  await fill(link, 'https://example.test/' + 'a'.repeat(950))
  // Independent editor writes with the same baseline before the UI submits.
  const secondStatus = await js(`(async()=>{
    const b=new FormData(); b.append('version','5'); b.append('imageAlt','Editor kedua'); b.append('linkUrl',''); b.append('openInNewTab','false');
    return (await fetch('/api/cms/article-sidebar-cta',{method:'PUT',body:b})).status;
  })()`)
  assert.equal(secondStatus, 200)
  setServerImage()
  await js('window.dispatchEvent(new Event("online")); document.dispatchEvent(new Event("visibilitychange")); true')
  await save()
  await wait(text('Versi server 7'))
  assert.equal(writes.at(-1).fields.version, '5')
  assert.equal(await src(), local)
  assert.equal(await js(`${q(alt)}.value`), 'Pekerjaan editor pertama')
  assert.ok(await js(`${q(submit)}.disabled && document.activeElement.id === 'sidebar-review-heading'`))

  for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
    await viewport(width, height)
    const layout = await js(`(() => {
      const root=document.documentElement, form=document.querySelector('main form');
      const img=${q(preview)}, r=img.getBoundingClientRect();
      const targets=[...form.querySelectorAll('button, input, select, summary')];
      return { overflow: root.scrollWidth>root.clientWidth+1 || form.scrollWidth>form.clientWidth+1,
        small: targets.filter(x=>x.getClientRects().length && (x.offsetHeight<44 || x.offsetWidth<44)).map(x=>x.id||x.textContent),
        ratio: Math.abs(r.width*img.naturalHeight-r.height*img.naturalWidth)<2,
        cancelOnRight: ${q(cancel)}.getBoundingClientRect().left >= ${q(filename)}.getBoundingClientRect().right,
        mobile: !!document.querySelector('[aria-label="Buka navigasi"]').getClientRects().length };
    })()`)
    assert.deepEqual(layout, { overflow: false, small: [], ratio: true, cancelOnRight: true, mobile: width < 1024 }, `${width}×${height}`)
    if (width === 390 || width === 1440) {
      await js('window.scrollTo(0,0)')
      await shot(`sidebar-cta-${width}`)
      await js(`${q('#sidebar-review-heading')}.scrollIntoView({block:'center'})`)
      await shot(`sidebar-cta-conflict-${width}`)
    }
    console.log(`${width}×${height}: overflow, rasio preview, breakpoint, target ≥44×44 OK`)
  }

  const conflictedWrites = writes.length
  await click('Pertahankan isian saya')
  assert.equal(writes.length, conflictedWrites)
  assert.equal(await src(), local)
  assert.equal(await js('document.activeElement.id'), 'sidebar-image-alt')
  await c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.equal(await js('document.activeElement.id'), 'sidebar-link')
  await js(`${q(cancel)}.click()`)
  assert.equal(await src(), settings.image.url)
  assert.equal(await blobAlive(local), false)
  setServerImage()
  await save()
  await wait(text('Versi server 8'))
  assert.equal(writes.at(-1).fields.version, '7')
  await pick('discard-on-review.png')
  const discard = await src()
  await click('Pakai versi server')
  assert.equal(await src(), discard)
  accept = true
  await click('Pakai versi server')
  assert.equal(await blobAlive(discard), false)
  assert.equal(await js(`${q(alt)}.value`), settings.imageAlt)
  accept = false

  await fill(alt, 'Tersimpan tetapi koneksi putus')
  scenario.put = 'disconnect'
  const beforeDisconnect = writes.length
  await save()
  await wait(text('Hasil simpan belum dapat dipastikan'))
  await delay(150)
  assert.equal(writes.length, beforeDisconnect + 1)
  assert.ok(await js(`${q(submit)}.disabled && !${q('#sidebar-server-review')}`))
  scenario.put = null
  await click('Periksa pengaturan tersimpan')
  await wait(text('Versi server 9'))
  assert.equal(writes.length, beforeDisconnect + 1)
  await click('Pertahankan isian saya')
  assert.ok(await js(`${q(submit)}.disabled`))
  await fill(alt, 'Penyimpanan berikutnya eksplisit')
  await save()
  await version(10)

  for (const status of [400, 401, 403, 500]) {
    await fill(alt, `Pekerjaan lokal ${status}`)
    scenario.put = status
    const before = writes.length
    await save()
    await wait(`!${text('Menyimpan…')}`)
    assert.equal(writes.length, before + 1)
    assert.equal(await js(`${q(alt)}.value`), `Pekerjaan lokal ${status}`)
    if (status === 400) assert.ok(await js(text('Gambar ditolak')))
    if (status === 401 || status === 403) {
      assert.ok(await js(`${q(submit)}.disabled && !!${button('Masuk kembali')}`))
      // Reopen to exercise the other access outcome independently.
      accept = true
      await c('Page.reload')
      await wait(`${q(alt)}?.value === ${JSON.stringify(settings.imageAlt)}`)
      accept = false
    }
  }
  scenario.put = null
  await click('Periksa pengaturan tersimpan')
  await wait(text('Versi server 10'))
  await click('Pertahankan isian saya')
  await pick('unmount.png')
  const unmount = await src()
  assert.equal(await js('!window.dispatchEvent(new Event("beforeunload",{cancelable:true}))'), true)
  await dashboard()
  assert.equal(await js('location.pathname'), path)
  assert.ok(confirms.some(text => text.includes('CTA sidebar')))
  accept = true
  await dashboard()
  await wait("location.pathname === '/dashboard'")
  assert.equal(await blobAlive(unmount), false)
  assert.equal(fixture.state.paths.filter(path => /^(POST|PUT|PATCH|DELETE) \/cms\//.test(path) && path !== 'PUT /cms/article-sidebar-cta').length, 0)
  console.log(`CTA sidebar: initial/configured, local previews, links, conflicts, no replay, permissions and navigation passed. Screenshots: ${artifacts}`)
} finally {
  ws?.close()
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = once(chrome, 'exit')
    chrome.kill()
    await exited
  }
  await fixture.stop()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}