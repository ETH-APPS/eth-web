// Run after building CMS; requires Chrome/Chromium, no browser test dependencies.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { bannerPng, fixtureEmail, fixturePassword, startBannerFixture } from './banner-fixture.mjs'

const chromePath = process.env.CHROME_BIN
if (!chromePath) throw new Error('Set CHROME_BIN to Chrome/Chromium')
const artifacts = process.env.BANNER_BROWSER_ARTIFACTS ?? join(tmpdir(), 'cms-banner-artifacts')
const profile = await mkdtemp(join(tmpdir(), 'cms-banner-chrome-'))
const fixture = await startBannerFixture()
const { origin, writes, banners, categories, scenario } = fixture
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
  const list = '/articles/banners'
  const title = '[aria-labelledby="banner-form-title"] input[type=text]'
  const description = '[aria-labelledby="banner-form-title"] textarea[required]'
  const desktop = '#banner-image'
  const mobile = 'input[type=file][id$="-file"]'
  const alt = 'input[id$="-alt"][aria-required=true]'
  const link = 'textarea[id$="-banner-link"]'
  const absoluteLink = 'https://wa.me/6281234567890?text=Halo%20CMS#cta'
  const internalLink = '/layanan?ref=cms#kontak'
  const preview = '[data-banner-preview="mobile"]'
  const linkShot = async name => {
    await js(`${q(link)}.scrollIntoView({block:'center', inline:'nearest'})`)
    await shot(name)
  }
  const dialog = 'dialog[aria-labelledby="banner-dialog-title"]'
  const categoryAction = '#article-category + button'
  const bannerAction = '#article-banner + button'
  const categoryInput = 'input[aria-label="Nama kategori baru"]'
  const categorySave = `${categoryInput} + button`
  const clickAction = async selector => {
    await wait(`!!${q(selector)}?.getClientRects().length`)
    await js(`${q(selector)}.click()`)
  }
  const viewports = [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]
  const pageControls = `[aria-labelledby="banner-form-title"] input:not([type=file]), ${link}, [aria-labelledby="banner-form-title"] button, [aria-label="Jenis pratinjau"] button`
  const png = bannerPng.toString('base64')
  const file = (selector, name, mime = 'image/png', data = `Uint8Array.from(atob('${png}'), c=>c.charCodeAt(0))`) => js(`(async()=>{
    const el = ${q(selector)}; const dt = new DataTransfer();
    if (${JSON.stringify(name)} !== null) dt.items.add(new File([${data}], ${JSON.stringify(name)}, {type:${JSON.stringify(mime)}}));
    el.files = dt.files; el.dispatchEvent(new Event('change', {bubbles:true}));
  })()`)
  const waitList = () => wait(`location.pathname === '${list}' && ${text('Daftar banner')} && !!document.querySelector('a[href$="/edit"]')`)
  const assertActiveMenu = async (href, current) => {
    await wait(`!!${q('nav[aria-label="Navigasi CMS"]')}`)
    const active = await js(`[...document.querySelectorAll('nav[aria-label="Navigasi CMS"] a.bg-primary-500')].map(link => [link.getAttribute('href'), link.getAttribute('aria-current')])`)
    assert.deepEqual(active, [[href, current]])
  }
  const edit = async (banner) => {
    await js(`${q(`a[href="${list}/${banner.id}/edit"]`)}.click()`)
    await wait(`${q(title)}?.value === ${JSON.stringify(banner.title)}`)
  }
  const layout = async (selector, controls, label) => {
    const measured = await js(`(() => {
    const root = ${q(selector)};
    return { width: document.documentElement.clientWidth, documentScroll: document.documentElement.scrollWidth, rootWidth: root.clientWidth, rootScroll: root.scrollWidth,
      small: [...root.querySelectorAll(${JSON.stringify(controls)})].filter(e=>e.getClientRects().length && e.getBoundingClientRect().height < 44).map(e=>[e.id || e.textContent.trim(), e.getBoundingClientRect().height]) };
  })()`)
    assert.ok(measured.documentScroll <= measured.width + 1 && measured.rootScroll <= measured.rootWidth + 1 && !measured.small.length, `${label}: ${JSON.stringify(measured)}`)
  }
  const pickerStyle = async (root) => {
    const styles = await js(`[...${q(root)}.querySelectorAll('.cms-file-picker-label')].map(el => {
      const style = getComputedStyle(el);
      return [el.textContent.trim(), el.offsetHeight, style.backgroundColor, style.borderTopWidth, style.fontSize, style.fontWeight, style.color];
    })`)
    assert.deepEqual(styles, Array.from({ length: 2 }, () => ['Pilih file', 36, 'rgba(0, 0, 0, 0)', '1px', '12px', '500', 'rgb(150, 35, 34)']))
  }
  const blobAlive = url => js(`fetch(${JSON.stringify(url)}).then(r=>r.ok,()=>false)`)
  const mobileSrc = () => js(`${q(`${preview} img`)}?.src`)
  const sampleMobile = `(await (async()=>{
    const canvas=document.createElement('canvas'); canvas.width=480; canvas.height=270;
    const ctx=canvas.getContext('2d'); ctx.fillStyle='#8b262f'; ctx.fillRect(0,0,480,270);
    ctx.fillStyle='#f5a176'; ctx.fillRect(60,60,360,150);
    return new Uint8Array(await (await fetch(canvas.toDataURL())).arrayBuffer());
  })())`
  const resetCreate = async () => {
    await navigate(`${list}/create`)
    await wait(`!!${q(title)}`)
    await delay(120)
  }
  const setContent = async name => { await fill(title, name); await fill(description, 'Deskripsi sintetis'); await file(desktop, 'desktop.png') }
  const previewClip = () => js(`(() => {
    const {x,y,width,height} = document.querySelector('[aria-labelledby="banner-preview-title"] [inert]').getBoundingClientRect();
    return {x,y,width,height,scale:1};
  })()`)

  await c('Page.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  await viewport(1440, 1000)
  await navigate('/login')
  await wait(`!!${q('#email')}`)
  await fill('#email', fixtureEmail)
  await fill('#password', fixturePassword)
  await click('Masuk')
  await wait("location.pathname === '/dashboard'")
  await resetCreate()
  await js('document.fonts.ready.then(()=>true)')
  if (process.argv.includes('--baseline')) {
    await shot('baseline-1440')
    await shot('baseline-preview', await previewClip())
  } else {
    await assertActiveMenu(list, 'location')
    for (const [url, pathname, menu] of [
      ['/articles/eb6a5ca5-ea20-4939-b3ab-2672c49341e7/edit?revision=1', '/articles/eb6a5ca5-ea20-4939-b3ab-2672c49341e7/edit', '/articles'],
      ['/articles/create', '/articles/create', '/articles'],
      ['/articles/tags', '/articles/categories', '/articles/categories'],
      ['/articles/sidebar-cta', '/articles/sidebar-cta', '/articles/sidebar-cta'],
    ]) {
      await navigate(url)
      await wait(`location.pathname === ${JSON.stringify(pathname)}`)
      await assertActiveMenu(menu, pathname === menu ? 'page' : 'location')
    }
    await resetCreate()
    assert.ok(await js(`${q(mobile)}.nextElementSibling.textContent.includes('Pilih file') && ${q(mobile)}.nextElementSibling.textContent.includes('Belum ada file')`))
    await shot('after-preview', await previewClip())
    await click('Mobile')
    assert.ok(await js(`${q(preview)}.textContent.includes('tampilan biasa')`))
    await click('Desktop')
    await click('Simpan banner')
    await wait(`${q(title)}.getAttribute('aria-invalid') === 'true' && ${q(desktop)}.getAttribute('aria-invalid') === 'true'`)
    await setContent('Banner desktop saja')
    await fill(link, '   ')
    await file(mobile, 'batal.png')
    await fill(alt, 'Tidak dikirim')
    await click('Batal pilih gambar mobile')
    await click('Simpan banner')
    await waitList()
    assert.deepEqual(writes.at(-1).fields, ['title', 'description', 'image'])

    await resetCreate()
    await setContent('Banner dengan mobile')
    for (const invalid of ['javascript:alert(1)', '//example.test', 'https:///example.test', 'https://?q=x', '/a\\b', '/a b', '\t/layanan', '/a\nb', '/a%2', `/${'🛳'.repeat(2048)}`, `/${'a\uFE0F'.repeat(1024)}`]) {
      await fill(link, invalid)
      await click('Simpan banner')
      await wait(`${q(link)}.getAttribute('aria-invalid') === 'true'`)
      assert.equal(writes.length, 1)
    }
    await fill(link, `  ${absoluteLink}  `)
    await file(mobile, `${'nama-panjang-'.repeat(22)}.png`, 'image/png', sampleMobile)
    await click('Mobile')
    const local = await mobileSrc()
    assert.ok(local.startsWith('blob:'))
    for (const [name, type, data] of [[null], ['salah.gif', 'image/gif'], ['kosong.png', 'image/png', 'new Uint8Array(0)'], ['besar.png', 'image/png', 'new Uint8Array(5*1024*1024+1)']]) {
      await file(mobile, name, type, data)
      assert.equal(await mobileSrc(), local)
    }
    await click('Simpan banner')
    await wait(`${q(alt)}.getAttribute('aria-invalid') === 'true'`)
    assert.equal(writes.length, 1)
    await fill(alt, '  Gambar sintetis  ')
    await wait(`${q(`${preview} img`)}.naturalWidth === 480`)
    assert.ok(await js(`(() => {
      const img = ${q(`${preview} img`)};
      return ${q(preview)}.children.length === 1 && img.alt === 'Gambar sintetis'
        && !img.closest('a')
        && Math.abs(img.width / img.height - 480/270) < 0.02;
    })()`))
    await js(`${button('Desktop')}.focus()`)
    assert.ok(await js(`document.activeElement === ${button('Desktop')}`))
    for (const type of ['rawKeyDown', 'keyUp']) await c('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 49 })
    await wait(`!${q(preview)} && !!${q('[aria-labelledby="banner-preview-title"] [inert]')}.getClientRects().length`)
    await click('Mobile')
    for (const [w, h] of viewports) {
      await viewport(w, h)
      await layout('main', pageControls, `create ${w}×${h}`)
      await js(`${q(mobile)}.focus()`)
      assert.ok(await js(`${q(mobile)} === document.activeElement && ${q(mobile)}.labels[0].textContent.includes('opsional')`))
      if (w === 390 || w === 1440) await linkShot(`create-${w}`)
    }
    await js(`${q(`a[href="${list}"]`)}.click(); true`)
    await wait(`location.pathname === '${list}/create'`)
    assert.match(confirms.at(-1), /belum disimpan/)
    scenario.failure = { status: 413, code: 'PAYLOAD_TOO_LARGE', fields: { mobileImage: ['MAX_SIZE'] } }
    await click('Simpan banner')
    await wait(`${q(mobile)}.getAttribute('aria-invalid') === 'true' && ${text('Ukuran gambar maksimal 5 MiB.')}`)
    assert.equal(await mobileSrc(), local)
    scenario.failure = { status: 400, code: 'VALIDATION_ERROR', fields: { linkUrl: ['INVALID_FORMAT'] } }
    await click('Simpan banner')
    await wait(`${q(link)}.getAttribute('aria-invalid') === 'true' && ${text('Link tujuan tidak valid')}`)
    assert.equal(await mobileSrc(), local)
    scenario.failure = null
    await click('Simpan banner')
    await waitList()
    assert.equal(writes.at(-1).alt, 'Gambar sintetis')
    assert.equal(writes.at(-1).link, absoluteLink)
    assert.equal(await blobAlive(local), false)
    assert.ok(await js(text('Ada gambar mobile')))
    const saved = banners.at(-1)
    await edit(saved)
    assert.equal(await js(`${q(link)}.value`), absoluteLink)
    await fill(link, internalLink)
    await clickAction(`a[href="${list}"]`)
    assert.match(confirms.at(-1), /belum disimpan/)
    await wait(`location.pathname.endsWith('/edit')`)
    await fill(link, ` ${absoluteLink} `)
    await wait(`${q(alt)}?.value === 'Gambar sintetis'`)
    for (const [w, h] of viewports) {
      await viewport(w, h)
      await layout('main', pageControls, `edit ${w}×${h}`)
      await assertActiveMenu(list, 'location')
      await pickerStyle('[aria-labelledby="banner-form-title"]')
      if (w === 390 || w === 1440) await linkShot(`edit-${w}`)
    }
    await file(desktop, 'desktop-baru.png')
    await click('Simpan perubahan')
    await waitList()
    assert.deepEqual(writes.at(-1).fields, ['title', 'description', 'image'])
    const desktopId = saved.image.id
    await edit(saved)
    await fill(alt, 'Alt baru')
    await file(mobile, 'pengganti.png')
    await click('Mobile')
    const replacement = await mobileSrc()
    await click('Batal ganti gambar mobile')
    assert.equal(await blobAlive(replacement), false)
    assert.equal(await js(`${q(alt)}.value`), 'Alt baru')
    await click('Hapus gambar mobile')
    await click('Batal hapus gambar mobile')
    assert.equal(await js(`${q(alt)}.value`), 'Alt baru')
    await click('Simpan perubahan')
    await waitList()
    assert.deepEqual(writes.at(-1).fields, ['title', 'description', 'mobileImageAlt'])
    await edit(saved)
    await click('Hapus gambar mobile')
    await file(mobile, 'pengganti.png')
    await fill(alt, 'Alt pengganti')
    await click('Simpan perubahan')
    await waitList()
    assert.deepEqual(writes.at(-1).fields, ['title', 'description', 'mobileImage', 'mobileImageAlt'])
    assert.equal(saved.image.id, desktopId)
    await edit(saved)
    await click('Hapus gambar mobile')
    assert.ok(saved.mobileImage)
    await click('Simpan perubahan')
    await waitList()
    assert.deepEqual(writes.at(-1).fields, ['title', 'description', 'removeMobileImage'])
    assert.equal(writes.at(-1).remove, 'true')
    assert.equal(saved.mobileImage, null)
    assert.equal(saved.linkUrl, absoluteLink)
    await edit(saved)
    await file(mobile, 'ditambah-kembali.png')
    await fill(alt, 'Ditambah kembali')
    await click('Simpan perubahan')
    await waitList()
    assert.equal(saved.mobileImageAlt, 'Ditambah kembali')

    for (const [input, expected] of [[internalLink, internalLink], ['', null], [`/${'🛳'.repeat(2047)}`, `/${'🛳'.repeat(2047)}`]]) {
      await edit(saved)
      await fill(link, input)
      await click('Simpan perubahan')
      await waitList()
      assert.deepEqual(writes.at(-1).fields, ['title', 'description', 'linkUrl'])
      assert.equal(writes.at(-1).link, input)
      assert.equal(saved.linkUrl, expected)
    }
    scenario.legacyRead = true
    await navigate(`${list}/${saved.id}/edit`)
    await wait(`${q(title)}?.value === ${JSON.stringify(saved.title)}`)
    assert.equal(await js(`${q(link)}.value`), '')
    await fill(title, 'Judul dari respons pembacaan lama')
    await click('Simpan perubahan')
    await waitList()
    assert.deepEqual(writes.at(-1).fields, ['title', 'description'])
    assert.equal(saved.linkUrl, `/${'🛳'.repeat(2047)}`)
    scenario.legacyRead = false
    await navigate(`${list}/${saved.id}/edit`)
    await wait(`${q(link)}?.value.length > 0`)
    await fill(link, '')
    scenario.failure = 'legacy-link'
    const beforeClear = writes.length
    await click('Simpan perubahan')
    await wait(text('Hasil simpan belum dapat dipastikan'))
    assert.equal(saved.linkUrl, null)
    assert.equal(writes.at(-1).link, '')
    await click('Periksa banner tersimpan')
    await wait(text('Link tujuan tersimpan: Tidak ada override.'))
    assert.equal(writes.length, beforeClear + 1)
    assert.ok(await js(`${button('Simpan perubahan')}.disabled && ${q(link)}.value === ''`))
    scenario.failure = null
    accept = true
    await clickAction(`a[href="${list}"]`)
    await waitList()
    accept = false
    console.log('Create, edit, local URLs, desktop/mobile independence, validation and viewport matrix passed')

    await navigate('/articles/create')
    await wait(`${q('#article-banner')}?.options.length > 1`)
    for (const [selector, label] of [[categoryAction, '+ Tambah kategori'], [bannerAction, '+ Tambah banner']]) {
      assert.equal(await js(`${q(selector)}?.textContent.trim()`), label, selector)
    }
    for (const [w, h] of viewports) {
      await viewport(w, h)
      await layout('main', `${categoryAction}, ${bannerAction}`, `grouping ${w}×${h}`)
      for (const selector of [categoryAction, bannerAction]) {
        assert.ok(await js(`(() => { const { width, height } = ${q(selector)}.getBoundingClientRect(); return width >= 44 && height >= 44 })()`), `${selector} at ${w}×${h}`)
      }
      if (w !== 390 && w !== 1440) continue
      await clickAction(categoryAction)
      await wait(`!!${q(categoryInput)}?.getClientRects().length && !${q(dialog)}.open`)
      await clickAction(categoryAction)
      await wait(`!${q(categoryInput)} && !${q(dialog)}.open`)
      await clickAction(categoryAction)
      const name = `Kategori fixture ${w}`
      await fill(categoryInput, name)
      const categoryCount = categories.length
      await clickAction(categorySave)
      await wait(`!${q(categoryInput)} && ${q('#article-category')}.selectedOptions[0]?.textContent === ${JSON.stringify(name)}`)
      assert.equal(categories.length, categoryCount + 1)
      const categoryId = categories.at(-1).id
      assert.equal(await js(`${q('#article-category')}.value`), categoryId)
      const title = `Banner fixture ${w}`
      await clickAction(bannerAction)
      await wait(`${q(dialog)}.open && !${q(categoryInput)}`)
      await fill('#banner-title', title)
      await fill('#banner-description', 'Uji pengelompokan artikel')
      await file(`${dialog} input[aria-label="Gambar banner"]`, 'dialog-desktop.png')
      await fill(link, internalLink)
      await clickAction(`${dialog} button[type=submit]`)
      await wait(`!${q(dialog)}.open && ${q('#article-banner')}.selectedOptions[0]?.textContent === ${JSON.stringify(title)}`)
      assert.equal(await js(`${q('#article-banner')}.value`), banners.at(-1).id)
      assert.equal(await js(`${q('#article-category')}.value`), categoryId)
      assert.equal(writes.at(-1).link, internalLink)
      console.log(`Grouping ${w}×${h}: category and banner open independently, save, and select the returned ID`)
    }
    await clickAction(bannerAction)
    await fill('#banner-title', 'Banner dialog')
    await fill('#banner-description', 'Uji jaringan dan pengiriman ganda')
    await file(`${dialog} input[aria-label="Gambar banner"]`, 'dialog-desktop.png')
    await file(mobile, `${'dialog-panjang-'.repeat(20)}.png`)
    await fill(alt, 'Alt dialog')
    await fill(link, absoluteLink)
    const dialogBlob = await js(`${q(`${dialog} input[id$="-file"] + label + img`)}.src`)
    for (const [w, h] of viewports) {
      await viewport(w, h)
      await layout(dialog, `button, input:not([type=file]), ${link}`, `dialog ${w}×${h}`)
      await pickerStyle(dialog)
      if (w === 390 || w === 1440) await linkShot(`dialog-${w}`)
    }
    scenario.failure = 'disconnect'
    scenario.delay = 300
    const beforeFailure = writes.length
    await js(`{ const form = ${q(`${dialog} form`)}; form.requestSubmit(); form.requestSubmit(); ${q(dialog)}.dispatchEvent(new Event('cancel', {cancelable:true})); }`)
    await wait(text('Hasil simpan belum dapat dipastikan'))
    assert.equal(writes.length, beforeFailure + 1)
    assert.ok(await js(`${q(dialog)}.open && ${button('Simpan banner')}.disabled && ${q(alt)}.value === 'Alt dialog'`))
    assert.ok(await blobAlive(dialogBlob))
    await fill(link, internalLink)
    await click('Periksa banner tersimpan')
    await wait(text(`Link tujuan tersimpan: ${absoluteLink}`))
    assert.equal(writes.length, beforeFailure + 1)
    assert.equal(await js(`${q(alt)}.value`), 'Alt dialog')
    assert.equal(await js(`${q(link)}.value`), internalLink)
    await click('Batal')
    assert.ok(await js(`${q(dialog)}.open`))
    accept = true
    await click('Batal')
    await wait(`!${q(dialog)}.open`)
    assert.equal(await blobAlive(dialogBlob), false)
    scenario.failure = null
    scenario.delay = 0
    await clickAction(bannerAction)
    assert.equal(await js(`${q('#banner-title')}.value`), '')
    assert.equal(await js(`${q(link)}.value`), '')
    await fill('#banner-title', 'Banner dipilih langsung')
    await fill('#banner-description', 'Banner baru dari editor')
    await file(`${dialog} input[aria-label="Gambar banner"]`, 'dialog-desktop.png')
    await file(mobile, 'dialog-mobile.png')
    await fill(alt, 'Mobile dari dialog')
    await fill(link, absoluteLink)
    await click('Simpan banner')
    await wait(`!${q(dialog)}.open && ${q('#article-banner')}.selectedOptions[0].textContent.includes('Banner dipilih langsung')`)
    assert.equal(await js(`${q('#article-banner')}.value`), banners.at(-1).id)
    assert.equal(writes.at(-1).alt, 'Mobile dari dialog')
    assert.equal(writes.at(-1).link, absoluteLink)
    console.log('Article dialog preserves local work on disconnect, does not retry, and selects the returned banner on success')

    await resetCreate()
    await file(mobile, 'keluar.png')
    await click('Mobile')
    const discarded = await mobileSrc()
    await js(`${q(`a[href="${list}"]`)}.click(); true`)
    await waitList()
    assert.equal(await blobAlive(discarded), false)

    await resetCreate()
    await setContent('Respons API lama')
    await file(mobile, 'legacy.png')
    await fill(alt, 'Alt tidak terkonfirmasi')
    scenario.failure = 'legacy'
    await click('Simpan banner')
    await wait(text('Hasil simpan belum dapat dipastikan'))
    assert.ok(await js(`${button('Simpan banner')}.disabled && ${q(alt)}.value === 'Alt tidak terkonfirmasi'`))

    await resetCreate()
    await setContent('Respons link berbeda')
    await fill(link, internalLink)
    scenario.failure = 'wrong-link'
    await click('Simpan banner')
    await wait(text('Hasil simpan belum dapat dipastikan'))
    assert.ok(await js(`${button('Simpan banner')}.disabled && ${q(link)}.value === ${JSON.stringify(internalLink)}`))
    for (const { fields } of writes) {
      assert.equal(fields.length, new Set(fields).size)
      for (const key of ['target', 'rel', 'nofollow', 'openInNewTab']) assert.ok(!fields.includes(key))
    }
    console.log(`Screenshots: ${artifacts}`)
  }
} finally {
  ws?.close()
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = once(chrome, 'exit')
    chrome.kill()
    await exited
  }
  await fixture.stop()
  await rm(profile, { recursive: true, force: true })
}