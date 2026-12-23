// Chrome smoke of the built CMS with a loopback API fixture and synthetic files.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { avatarPng, fixtureEmail, fixturePassword, startProfileFixture } from './profile-fixture.mjs'

const chromePath = process.env.CHROME_BIN
if (!chromePath) throw new Error('Set CHROME_BIN to Chrome/Chromium')
const artifacts = process.env.PROFILE_BROWSER_ARTIFACTS ?? join(tmpdir(), 'cms-profile-artifacts')
const chromeProfile = await mkdtemp(join(tmpdir(), 'cms-profile-chrome-'))
const fixture = await startProfileFixture()
const { origin, state } = fixture
const chrome = spawn(chromePath, [
  '--headless', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--remote-debugging-port=0', `--user-data-dir=${chromeProfile}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] })
let ws
try {
  const devTools = await Promise.race([
    new Promise((resolve, reject) => {
      chrome.once('error', reject)
      let stderr = ''
      chrome.stderr.on('data', chunk => {
        stderr += chunk
        const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/)
        if (match) resolve(`http://${new URL(match[1]).host}`)
      })
    }), delay(10_000).then(() => { throw new Error('Chrome startup timed out') }),
  ])
  const [target] = (await (await fetch(`${devTools}/json/list`)).json()).filter(t => t.type === 'page')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let seq = 0
  const pending = new Map()
  const browserErrors = []
  const requests = []
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id) }
    else if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails)
    else if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url)
  }
  const c = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, result => result.error ? reject(new Error(`${method}: ${result.error.message}`)) : resolve(result.result))
    ws.send(JSON.stringify({ id, method, params }))
  })
  const js = async expression => {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) throw new Error(`Browser expression failed: ${expression}`)
    return result.result.value
  }
  const wait = async expression => {
    for (let n = 0; n < 150; n++) { if (await js(expression).catch(() => false)) return; await delay(40) }
    throw new Error(`Browser timed out: ${expression}`)
  }
  const reload = async () => {
    await js('window.profileReloadMarker = true')
    await c('Page.reload')
    await wait('window.profileReloadMarker !== true && document.readyState === "complete"')
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const headerPhoto = '#cms-profile-link img'
  const waitHeaderPhoto = url => wait(`${q(headerPhoto)}?.getAttribute('src') === ${JSON.stringify(url)} && ${q(headerPhoto)}.complete && ${q(headerPhoto)}.naturalWidth > 0`)
  const has = text => `document.body.innerText.includes(${JSON.stringify(text)})`
  const fill = async (selector, value) => {
    await js(`(()=>{const el=${q(selector)};el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  }
  const click = selector => js(`${q(selector)}.click()`)
  const clickText = text => js(`[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(text)}).click()`)
  const choose = async file => {
    const { root } = await c('DOM.getDocument')
    const { nodeId } = await c('DOM.querySelector', { nodeId: root.nodeId, selector: '#profile-avatar' })
    await c('DOM.setFileInputFiles', { nodeId, files: [file] })
  }
  const save = async () => {
    const before = state.writes.length
    await click('#profile-save')
    for (let i = 0; i < 100 && state.writes.length === before; i++) await delay(20)
    assert.equal(state.writes.length, before + 1)
    await wait(`${has('Profil berhasil disimpan.')} && ${q('#profile-save')}.disabled && !${q('#profile-firstName')}.disabled && ${q('#profile-save')}.textContent.trim() === 'Simpan profil'`)
    await wait("!!document.querySelector('[data-sonner-toast][data-type=success]')")
    if (state.user.avatarUrl) await waitHeaderPhoto(state.user.avatarUrl)
    else await wait(`!${q(headerPhoto)}`)
  }
  const setConfirm = async value => js(`window.confirmResult=${value};window.confirmCalls=[];window.confirm=(message)=>{window.confirmCalls.push(message);return window.confirmResult}`)
  await c('Page.enable')
  await c('Runtime.enable')
  await c('Network.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  await c('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await c('Page.navigate', { url: `${origin}/login` })
  await wait(`!!${q('#email')}`)
  await fill('#email', fixtureEmail)
  await fill('#password', fixturePassword)
  await clickText('Masuk')
  await wait("location.pathname === '/dashboard'")
  assert.equal(await js(`!!${q(headerPhoto)}`), false)
  assert.equal(await js(`${q('#cms-profile-link > span')}.textContent.trim()`), 'W')
  await js(`${q('#cms-profile-link')}.focus()`)
  await c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await wait(`${q('#profile-firstName')}?.value === 'Widya'`)
  await setConfirm(false)
  assert.equal(await js('location.pathname'), '/profile')
  assert.equal(await js(`!!${q('#cms-sidebar a[href="/settings"]')}`), false)
  assert.equal(await js(`${q('#profile-save')}.disabled`), true)
  assert.equal(await js("document.querySelectorAll('h1').length"), 1)
  await js('window.profileReloadMarker = true')
  await c('Page.navigate', { url: `${origin}/settings` })
  await wait(`window.profileReloadMarker !== true && location.pathname === '/profile' && ${q('#profile-firstName')}?.value === 'Widya'`)
  await setConfirm(false)
  await mkdir(artifacts, { recursive: true })
  const photo = join(chromeProfile, 'avatar.png')
  const unsupported = join(chromeProfile, 'avatar.svg')
  const oversized = join(chromeProfile, 'oversized.png')
  await writeFile(photo, avatarPng)
  await writeFile(unsupported, '<svg></svg>')
  await writeFile(oversized, Buffer.alloc(5 * 1024 * 1024 + 1))

  await choose(unsupported)
  await wait(has('Pilih gambar JPEG, PNG, atau WebP.'))
  await choose(oversized)
  await wait(has('Ukuran foto maksimal 5 MiB.'))
  assert.equal(state.writes.length, 0)
  await choose(photo)
  await wait(`${q('img[alt="Pratinjau foto profil"]')}?.getAttribute('src').startsWith('blob:')`)
  await fill('#profile-firstName', 'Updated')
  await fill('#profile-bio', 'Biography updated from the browser.')
  assert.equal(state.writes.length, 0, 'selecting a photo never uploads immediately')
  assert.equal(await js(`!!${q(headerPhoto)}`), false, 'local preview does not replace the saved header avatar')
  state.delay = 350
  await click('#profile-save')
  await wait(has('Menyimpan…'))
  await click('#profile-save')
  assert.equal(await js(`${q('#profile-firstName')}.disabled && ${q('#profile-save')}.disabled`), true)
  await wait(has('Profil berhasil disimpan.'))
  await wait(`${q('#profile-save')}.disabled`)
  await wait("document.querySelector('header').innerText.includes('Updated Nuraini')")
  await waitHeaderPhoto(state.user.avatarUrl)
  assert.equal(state.writes.length, 1, 'one save for data and avatar, including duplicate clicks')
  assert.deepEqual(state.writes[0].profile, { firstName: 'Updated', authorProfile: { bio: 'Biography updated from the browser.' } })
  assert.deepEqual(state.writes[0].avatar.bytes, avatarPng)
  state.delay = 0
  await reload()
  await wait(`${q('#profile-firstName')}?.value === 'Updated'`)
  await setConfirm(false)
  assert.equal(await js(`${q('#profile-bio')}.value`), 'Biography updated from the browser.')
  assert.ok(await js(`${q('img[alt="Pratinjau foto profil"]')}?.src.includes('avatar=1')`))
  await waitHeaderPhoto(state.user.avatarUrl)
  const savedHeaderUrl = state.user.avatarUrl
  await choose(photo)
  assert.equal(await js(`${q(headerPhoto)}.getAttribute('src')`), savedHeaderUrl)
  await save()
  assert.deepEqual(state.writes.at(-1).fields, ['avatar'])
  await click('#profile-remove-avatar')
  await wait(has('Foto akan dihapus setelah profil disimpan.'))
  await clickText('Batalkan perubahan foto')
  assert.equal(await js(`${q('#profile-save')}.disabled`), true)
  await click('#profile-remove-avatar')
  await save()
  assert.equal(state.user.avatarUrl, null)
  assert.equal(await js(`${q('#cms-profile-link > span')}.textContent.trim()`), 'U')
  assert.deepEqual(state.writes.at(-1).profile, { removeAvatar: true })
  console.log('Login → header profile link (keyboard) → choose/preview → combined save → header and reload → avatar-only → cancel removal → remove: OK')

  const count = state.writes.length
  await fill('#profile-firstName', 'x')
  await click('#profile-save')
  await wait(has('Nama depan minimal 2 karakter.'))
  assert.equal(state.writes.length, count)
  await fill('#profile-firstName', 'Updated')
  await fill('#profile-linkedinUrl', 'https://example.test/profile')
  await click('#profile-save')
  await wait(has('Gunakan URL HTTPS profil LinkedIn'))
  assert.equal(state.writes.length, count)
  await fill('#profile-linkedinUrl', '')
  await fill('#profile-bio', 'Preserved unsaved biography.')
  state.failure = 400
  await click('#profile-save')
  await wait(has('Bio ditolak API.'))
  assert.equal(await js(`${q('#profile-bio')}.value`), 'Preserved unsaved biography.')
  state.failure = 503
  await choose(photo)
  await click('#profile-save')
  await wait(has('Foto belum dapat diunggah.'))
  assert.equal(await js(`${q('#profile-bio')}.value`), 'Preserved unsaved biography.')
  assert.ok(await js(has('Foto dipilih: avatar.png')))
  state.failure = null
  await save()
  await fill('#profile-firstName', 'Confirmed after disconnect')
  state.commitThenDisconnect = true
  await click('#profile-save')
  await wait(has('Penyimpanan belum dapat dikonfirmasi.'))
  assert.equal(await js(`${q('#profile-save')}.disabled`), true)
  state.commitThenDisconnect = false
  const afterUncertain = state.writes.length
  await clickText('Periksa profil tersimpan')
  await wait(has('Profil yang tersimpan saat ini'))
  assert.equal(state.writes.length, afterUncertain, 'inspection is a GET, never mutation retry')
  assert.equal(await js(`${q('#profile-firstName')}.value`), 'Confirmed after disconnect')
  assert.equal(await js(`${q('#profile-save')}.disabled`), true)
  await fill('#profile-firstName', 'Unsaved navigation')
  await click('a[href="/dashboard"]')
  await wait('window.confirmCalls.length > 0')
  assert.equal(await js('location.pathname'), '/profile')
  assert.equal(await js(`${q('#profile-firstName')}.value`), 'Unsaved navigation')
  await setConfirm(true)
  await clickText('Batalkan perubahan')
  await wait(`${q('#profile-firstName')}.value === 'Confirmed after disconnect'`)
  assert.equal(await js(`${q('#profile-save')}.disabled`), true)
  console.log('Local validation, nested API field errors, 503 retaining file/data, disconnect after commit, inspection and unsaved navigation: OK')

  await fill('#profile-slug', 'Invalid Slug')
  await click('#profile-save')
  await wait(has('Gunakan huruf kecil, angka, dan tanda hubung'))
  await fill('#profile-slug', 'updated-writer')
  state.slugConflict = true
  await click('#profile-save')
  await wait(has('Slug sudah digunakan'))
  assert.equal(await js(`${q('#profile-slug')}.value`), 'updated-writer')
  state.slugConflict = false
  await save()
  assert.equal(state.user.authorProfile.slug, 'updated-writer')
  assert.deepEqual(state.writes.at(-1).profile, { authorProfile: { slug: 'updated-writer' } })
  await reload()
  await wait(`${q('#profile-slug')}?.value === 'updated-writer'`)
  await setConfirm(true)
  console.log('Editable author slug: invalid format, conflict preserving input, successful single-endpoint save and reload: OK')

  state.user.avatarUrl = `${origin}/missing-profile-photo.png`
  await clickText('Muat ulang profil')
  await wait(`!${q(headerPhoto)}`)
  assert.equal(await js(`${q('#cms-profile-link > span')}.textContent.trim()`), 'C')
  state.user.avatarUrl = `${origin}/logo.png?avatar=recovered`
  await clickText('Muat ulang profil')
  await waitHeaderPhoto(state.user.avatarUrl)
  await click('a[href="/dashboard"]')
  await wait("location.pathname === '/dashboard'")
  await waitHeaderPhoto(state.user.avatarUrl)
  await click('#cms-profile-link')
  await wait(`${q('#profile-firstName')}?.value === 'Confirmed after disconnect'`)
  console.log('Header avatar: initial fallback, saved photo, instant replacement/removal, broken-image fallback, recovery and persistence across pages: OK')

  await fill('#profile-firstName', 'NamaPanjang'.repeat(9))
  await fill('#profile-lastName', 'NamaBelakang'.repeat(8))
  await fill('#profile-bio', 'Teks profil panjang tanpa kehilangan baris.\n'.repeat(20))
  await save()
  for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
    await c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await delay(200)
    const metrics = await js(`(()=>{
      const panel=document.querySelector('main section');const bounds=panel.getBoundingClientRect();
      const escaped=[...panel.querySelectorAll('*')].filter(el=>{
        const r=el.getBoundingClientRect();return r.width>0 && getComputedStyle(el).display!=='inline' && (r.left<bounds.left-1 || r.right>bounds.right+1);
      }).map(el=>el.tagName+':'+el.id);
      const controls=[...panel.querySelectorAll('button,input,textarea')].filter(el=>el.getClientRects().length).map(el=>[el.offsetWidth,el.offsetHeight]);
      return {horizontal:document.documentElement.scrollWidth>innerWidth,escaped,controls,hamburger:!!document.querySelector('[aria-label="Buka navigasi"]').getClientRects().length};
    })()`)
    assert.equal(metrics.horizontal, false, JSON.stringify({ width, metrics }))
    assert.deepEqual(metrics.escaped, [], JSON.stringify({ width, metrics }))
    assert.ok(metrics.controls.every(([w, h]) => w >= 44 && h >= 44), JSON.stringify({ width, metrics }))
    assert.equal(metrics.hamburger, width < 1024)
    const profileLink = await js(`(()=>{const el=${q('#cms-profile-link')};const r=el.getBoundingClientRect();return {width:r.width,height:r.height,right:r.right,left:r.left,href:el.getAttribute('href')}})()`)
    assert.ok(profileLink.width >= 44 && profileLink.height >= 44 && profileLink.left >= 0 && profileLink.right <= width, JSON.stringify({width, profileLink}))
    assert.equal(profileLink.href, '/profile')
    const photoSize = await js(`(()=>{const r=${q(headerPhoto)}.getBoundingClientRect();return [r.width,r.height]})()`)
    assert.deepEqual(photoSize, [36, 36])
    await js(`${q('#profile-firstName')}.focus()`)
    await c('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
    await wait(`document.activeElement === ${q('#profile-lastName')} && getComputedStyle(document.activeElement).outlineWidth === '2px'`)
    if (width < 1024) {
      await click('[aria-label="Buka navigasi"]')
      await wait("getComputedStyle(document.querySelector('#cms-sidebar')).visibility === 'visible'")
      await click('[aria-label="Tutup navigasi"]')
    }
    if ([390, 1440].includes(width)) {
      await js('document.activeElement.blur();window.scrollTo(0,0)')
      await wait(`Math.abs(document.querySelector('#cms-sidebar').getBoundingClientRect().left - ${width >= 1024 ? 0 : -240}) < 1`)
      const fullHeight = await js('document.documentElement.scrollHeight')
      const image = await c('Page.captureScreenshot', { captureBeyondViewport: true, fromSurface: true, clip: { x: 0, y: 0, width, height: fullHeight, scale: 1 } })
      await writeFile(join(artifacts, `profile-${width}.png`), Buffer.from(image.data, 'base64'))
    }
    console.log(`${width}×${height}: no overflow, ≥44 px controls, keyboard focus and navigation breakpoint OK`)
  }
  state.user.authorProfile = null
  await reload()
  await wait(has('Profil penulis belum tersedia untuk akun ini.'))
  await setConfirm(true)
  assert.equal(await js(`!!${q('#profile-bio')}`), false)
  await fill('#profile-firstName', 'Without author')
  await save()
  assert.deepEqual(state.writes.at(-1).profile, { firstName: 'Without author' })
  await fill('#profile-firstName', 'Permission failed')
  state.allowCms = false
  await click('#profile-save')
  await wait(has('Akun ini tidak memiliki akses CMS.'))
  assert.equal(await js(`${q('#profile-firstName')}.value`), 'Permission failed')
  assert.equal(await js(`${q('#profile-save')}.disabled`), true)
  state.allowCms = true
  await clickText('Muat ulang profil')
  await wait(has('Profil tersimpan sudah dimuat.'))
  state.expired = true
  await click('#profile-save')
  await wait(has('Sesi berakhir.'))
  assert.equal(await js(`${q('#profile-firstName')}.value`), 'Permission failed')
  await clickText('Masuk kembali')
  await wait("location.pathname === '/login'")
  assert.deepEqual(browserErrors, [])
  const exposed = await js('JSON.stringify([localStorage,sessionStorage,document.cookie,document.documentElement.outerHTML,window.__NUXT__])')
  for (const secret of state.secrets) assert.ok(!exposed.includes(secret) && !fixture.logs().includes(secret))
  assert.ok(requests.every(url => !/^https?:/.test(url) || new URL(url).origin === origin), 'browser only contacts CMS in fixture')
  console.log('No author profile, 403/401 preserving form, sign-in again, no runtime errors or token exposure: OK')
  console.log(`Screenshots: ${artifacts}`)
} finally {
  ws?.close()
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) { const exited = once(chrome, 'exit'); chrome.kill(); await exited }
  await fixture.stop()
  await rm(chromeProfile, { recursive: true, force: true, maxRetries: 3 })
}
