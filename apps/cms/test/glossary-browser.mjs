// Build CMS first. CHROME_BIN must point to an installed Chrome/Chromium.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fixtureEmail, fixturePassword } from './rmb-rate-fixture.mjs'
import { startGlossaryFixture } from './glossary-fixture.mjs'

const chromeBin = process.env.CHROME_BIN
if (!chromeBin) throw new Error('Set CHROME_BIN to an absolute Chrome/Chromium path')
const artifacts = process.env.GLOSSARY_BROWSER_ARTIFACTS ?? join(tmpdir(), 'cms-glossary-artifacts')
const profile = await mkdtemp(join(tmpdir(), 'cms-glossary-chrome-'))
const fixture = await startGlossaryFixture()
const { origin, control, entries, articles, requests } = fixture
const chrome = spawn(chromeBin, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let socket
const urls = []

async function connect() {
  const timeout = new AbortController()
  const devtools = await Promise.race([
    new Promise((resolve, reject) => {
      let stderr = ''
      chrome.once('error', reject)
      chrome.stderr.on('data', chunk => {
        stderr += chunk
        const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/)
        if (match) resolve(`http://${new URL(match[1]).host}`)
      })
    }),
    delay(10_000, null, { signal: timeout.signal }).then(() => { throw new Error('Chrome did not start') }),
  ]).finally(() => timeout.abort())
  const target = (await (await fetch(`${devtools}/json/list`)).json()).find(item => item.type === 'page')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let nextId = 0
  const pending = new Map()
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    } else if (message.method === 'Network.requestWillBeSent') urls.push(message.params.request.url)
  }
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)) }, 10_000)
    pending.set(id, ({ result, error }) => {
      clearTimeout(timeout)
      if (error) reject(new Error(`${method}: ${error.message}`))
      else resolve(result)
    })
    socket.send(JSON.stringify({ id, method, params }))
  })
}

try {
  const c = await connect()
  await c('Page.enable')
  await c('Network.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  const js = async expression => {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) throw new Error(`${expression}: ${result.exceptionDetails.exception?.description}`)
    return result.result.value
  }
  const wait = async expression => {
    for (let i = 0; i < 150; i++) {
      if (await js(expression).catch(() => false)) return
      await delay(40)
    }
    throw new Error(`Timed out: ${expression}\n${await js('document.body.innerText')}`)
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const txt = JSON.stringify
  const has = (text, selector = 'body') => `${q(selector)}?.innerText.includes(${txt(text)})`
  const dialog = 'dialog[open]'
  const button = (label, scope = 'body') => `Array.from(${q(scope)}?.querySelectorAll('button') ?? []).find(b => b.getClientRects().length && (b.textContent.trim() === ${txt(label)} || b.getAttribute('aria-label') === ${txt(label)}))`
  const click = (label, scope) => js(`${button(label, scope)}.click()`)
  const fill = (selector, value) => js(`{ const e = ${q(selector)}; e.value = ${txt(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); }`)
  const valueIs = (selector, value) => `${q(selector)}?.value === ${txt(value)}`
  const openEditor = async (label = 'Tambah keyword') => {
    await click(label)
    await wait("document.activeElement?.id === 'glossary-keyword'")
  }
  const save = () => click('Simpan keyword', dialog)
  const reload = () => c('Page.reload')
  const viewport = (width, height) => c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  const key = async (key, code, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) await c('Input.dispatchKeyEvent', { type, key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, modifiers })
  }
  const successCount = () => js("document.querySelectorAll('[data-sonner-toast][data-type=success]:not([data-removed=true])').length")

  await viewport(1440, 900)
  await c('Page.navigate', { url: `${origin}/glossary` })
  await wait("location.pathname === '/login' && !!document.querySelector('#email')")
  await fill('#email', fixtureEmail)
  await fill('#password', fixturePassword)
  await click('Masuk')
  await wait(`!!${q('a[href="/glossary"]')} && location.pathname !== '/login'`)
  control.listDelay = 400
  if (await js("location.pathname !== '/glossary'")) await js(`${q('a[href="/glossary"]')}.click()`)
  else await reload()
  await wait(has('Memuat glosarium'))
  await wait(has('Belum ada keyword.'))
  control.listDelay = 0
  control.list = 503
  await reload()
  await wait(has('Daftar keyword gagal dimuat.'))
  control.list = 0
  await click('Coba lagi')
  await wait(has('Belum ada keyword.'))

  control.pickerEmpty = true
  await openEditor()
  await wait(has('Belum ada artikel terbit.', dialog))
  await save()
  await wait(has('Masukkan keyword 1–180 karakter.', dialog))
  await key('Escape', 27)
  await wait(`!${q(dialog)} && document.activeElement === ${button('Tambah keyword')}`)
  const selection = 'dialog[open] fieldset [aria-live=polite]'
  const createWithoutArticle = async (keyword, pickerState, query) => {
    await openEditor()
    await fill('#glossary-article-search', query)
    await click('Cari', dialog)
    await wait(has(pickerState, dialog))
    await fill('#glossary-keyword', keyword)
    assert.ok(await js(has('Belum ada artikel', selection)))
    await save()
    await wait(`!${q(dialog)} && ${has(keyword, 'main')}`)
    assert.deepEqual(requests.filter(r => r.method === 'POST').at(-1).body, { keyword, articleId: null })
    return [...entries.values()].find(entry => entry.keyword === keyword).id
  }
  const unlinkedId = await createWithoutArticle('Tanpa tujuan', 'Tidak ada artikel terbit yang cocok.', 'Kosong')
  control.pickerEmpty = false
  control.pickerDelay = 1200
  const loadingId = await createWithoutArticle('Picker loading', 'Memuat artikel terbit', 'Loading')
  control.pickerDelay = 0
  control.picker = 503
  const failedId = await createWithoutArticle('Picker gagal', 'Pilihan artikel gagal dimuat.', 'Gagal')
  assert.ok([...entries.values()].every(entry => entry.article === null))
  await click('Hapus Picker gagal')
  assert.ok(await js(has('Belum ada artikel yang ditautkan', dialog)))
  await click('Hapus keyword', dialog)
  await wait(`!${q(dialog)} && !${has('Picker gagal', 'main')}`)
  assert.ok(!entries.has(failedId))
  entries.delete(loadingId)
  await reload()
  await wait(has('Tanpa tujuan', 'main'))
  control.picker = 0
  await openEditor('Ubah Tanpa tujuan')
  await wait(has('Panduan Impor 1', dialog))
  await js(`${q('dialog[open] li:first-child button')}.click()`)
  await save()
  await wait(`!${q(dialog)}`)
  assert.equal(entries.get(unlinkedId).article.id, articles[0].id)
  await reload()
  await wait(has('Tanpa tujuan', 'main'))
  await openEditor('Ubah Tanpa tujuan')
  control.picker = 503
  await fill('#glossary-article-search', 'Error saat edit')
  await click('Cari', dialog)
  await wait(has('Pilihan artikel gagal dimuat.', dialog))
  assert.ok(await js(has('panduan-impor-1', selection)))
  const puts = requests.filter(r => r.method === 'PUT').length
  await click('Lepas artikel', dialog)
  await wait(`document.activeElement === ${q('#glossary-article-search')}`)
  assert.ok(await js(has('Belum ada artikel', selection)))
  await click('Batal', dialog)
  await wait(`!${q(dialog)} && document.activeElement === ${button('Ubah Tanpa tujuan')}`)
  assert.equal(requests.filter(r => r.method === 'PUT').length, puts)
  assert.equal(entries.get(unlinkedId).article.id, articles[0].id)
  await openEditor('Ubah Tanpa tujuan')
  await click('Lepas artikel', dialog)
  control.save = 'disconnect'
  await save()
  await wait(has('Keyword gagal disimpan.', dialog))
  assert.ok(await js(`${valueIs('#glossary-keyword', 'Tanpa tujuan')} && ${has('Belum ada artikel', selection)}`))
  assert.equal(entries.get(unlinkedId).article.id, articles[0].id)
  control.save = 0
  await save()
  await wait(`!${q(dialog)}`)
  assert.deepEqual(requests.filter(r => r.method === 'PUT').at(-1).body, { keyword: 'Tanpa tujuan', articleId: null })
  await reload()
  await wait(`${has('Tanpa tujuan', 'main')} && ${has('Belum ada artikel', 'main')}`)
  assert.equal(entries.get(unlinkedId).article, null)
  console.log('Null create with empty/loading/error picker, attach, cancel detach, failed detach retry, reload and null delete: OK')
  entries.delete(unlinkedId)
  await reload()
  await wait(has('Belum ada keyword.'))
  await openEditor()
  await wait(has('Pilihan artikel gagal dimuat.', dialog))
  control.picker = 0
  await click('Coba lagi', dialog)
  await wait(has('Panduan Impor 1', dialog))
  await fill('#glossary-article-search', 'Tidak ditemukan')
  await click('Cari', dialog)
  await wait(has('Tidak ada artikel terbit yang cocok.', dialog))
  await fill('#glossary-article-search', 'Impor')
  await js(`${q('#glossary-article-search')}.focus()`)
  await key('Enter', 13)
  await wait(has('Panduan Impor 1', dialog))
  await fill('#glossary-keyword', 'CBM')
  await js(`${q('dialog[open] li:first-child button')}.click()`)
  const picker = 'dialog[open] ul[aria-label="Hasil pencarian artikel terbit"]'
  const dialogHeight = await js(`${q(dialog)}.offsetHeight`)
  await js(`window.originalEditor = ${q(dialog)}`)
  control.pickerDelay = 700
  await click('Berikutnya', dialog)
  await wait(`${q(picker)}?.getAttribute('aria-busy') === 'true' && ${has('Memuat artikel terbit', dialog)}`)
  assert.ok(await js(`${q(dialog)} === window.originalEditor && ${q(dialog)}.offsetHeight === ${dialogHeight}`))
  assert.ok(await js(`${valueIs('#glossary-keyword', 'CBM')} && ${has('panduan-impor-1', selection)}`))
  assert.ok(await js(`${q(`${picker} button`)}.disabled && !${button('Simpan keyword', dialog)}.disabled`))
  await click('Berikutnya', dialog)
  await wait(has('Panduan Impor 8', dialog))
  assert.equal(requests.filter(r => r.path.startsWith('/articles?') && new URL(r.path, origin).searchParams.get('page') === '2').length, 1)
  assert.ok(await js(`${q(dialog)} === window.originalEditor && ${q(picker)}.getAttribute('aria-busy') === 'false'`))
  control.pickerDelay = 0
  await js(`${q('dialog[open] li:last-child button')}.focus()`)
  assert.ok(await js(`document.activeElement === ${q('dialog[open] li:last-child button')}`))
  await key(' ', 32)
  await wait(`${q('dialog[open] li:last-child button')}?.getAttribute('aria-pressed') === 'true'`)
  control.delay = 650
  const before = await successCount()
  const writes = requests.filter(r => r.method === 'POST').length
  await js(`{ const form = ${q('dialog[open] form')}; form.requestSubmit(); form.requestSubmit(); }`)
  await wait(`${q('dialog[open] button[type=submit]')}?.disabled`)
  await key('Escape', 27)
  assert.ok(await js(`!!${q(dialog)}`))
  assert.equal(await successCount(), before)
  await wait(`!${q(dialog)} && ${has('CBM', 'main')}`)
  assert.equal(requests.filter(r => r.method === 'POST').length, writes + 1)
  assert.deepEqual(requests.filter(r => r.method === 'POST').at(-1).body, { keyword: 'CBM', articleId: articles[7].id })
  control.delay = 0

  await openEditor()
  await wait(has('Panduan Impor 1', dialog))
  await click('Berikutnya', dialog)
  await wait(has('Panduan Impor 8', dialog))
  await js(`${q('dialog[open] li:last-child button')}.click()`)
  await fill('#glossary-keyword', ' cbm ')
  await save()
  await wait(has('Keyword ini sudah digunakan.', dialog))
  assert.ok(await js(valueIs('#glossary-keyword', ' cbm ')))
  await fill('#glossary-keyword', 'Sea Freight')
  for (const [failure, message] of [['scheduled', 'Artikel ini belum terbit.'], ['disconnect', 'Keyword gagal disimpan.']]) {
    control.save = failure
    await save()
    await wait(has(message, dialog))
    assert.ok(await js(`${valueIs('#glossary-keyword', 'Sea Freight')} && ${q('dialog[open] li:last-child button')}?.getAttribute('aria-pressed') === 'true'`))
  }
  control.save = 0
  await save()
  await wait(`!${q(dialog)} && ${has('Sea Freight', 'main')}`)
  assert.equal([...entries.values()].filter(e => e.article.id === articles[7].id).length, 2)

  await openEditor('Ubah Sea Freight')
  await wait(has('Panduan Impor 1', dialog))
  assert.ok(await js(has('panduan-impor-8', 'dialog[open] [aria-live=polite]')))
  await js(`${q('dialog[open] li:first-child button')}.click()`)
  await fill('#glossary-keyword', 'Ocean Freight')
  await save()
  await wait(`!${q(dialog)} && ${has('Ocean Freight', 'main')}`)
  await reload()
  await wait(has('Ocean Freight', 'main'))
  assert.equal([...entries.values()].find(e => e.keyword === 'Ocean Freight').article.id, articles[0].id)
  await fill('#glossary-search', 'Panduan Impor 1')
  await click('Cari', 'main section')
  await wait(`${has('Ocean Freight', 'main')} && !${has('CBM', 'main')}`)
  await fill('#glossary-search', 'Tidak cocok')
  await click('Cari', 'main section')
  await wait(has('Tidak ada keyword yang cocok.'))
  await fill('#glossary-search', '')
  await click('Cari', 'main section')
  await wait(has('CBM', 'main'))

  await openEditor('Ubah Ocean Freight')
  entries.delete([...entries.values()].find(e => e.keyword === 'Ocean Freight').id)
  await fill('#glossary-keyword', 'Local edit')
  await save()
  await wait(has('Entri ini sudah dihapus.', dialog))
  await wait(`${valueIs('#glossary-keyword', 'Local edit')} && ${q('dialog[open] button[type=submit]')}.disabled && !${has('Ocean Freight', 'main')}`)
  await click('Tutup', dialog)
  await wait(`!${q(dialog)} && document.activeElement === ${button('Tambah keyword')}`)
  await click('Hapus CBM')
  assert.ok(await js(`${has('CBM', dialog)} && ${has('Panduan Impor 8', dialog)}`))
  control.delete = 503
  await click('Hapus keyword', dialog)
  await wait(has('Keyword gagal dihapus.', dialog))
  control.delete = 0
  await click('Hapus keyword', dialog)
  await wait(`!${q(dialog)} && ${has('Belum ada keyword.')}`)
  await reload()
  await wait(has('Belum ada keyword.'))
  assert.equal(entries.size, 0)
  console.log('Browser CRUD, page-2 cross-author picker, shared target, reload, validation, conflicts, missing edit, retries, keyboard and single submit: OK')

  for (let i = 0; i < 12; i++) fixture.add(`Istilah ${String(i + 1).padStart(2, '0')}`, i % 2 === 0 ? null : articles[0])
  articles[7].title = `Judul ${'panjang'.repeat(24)}`
  articles[7].slug = `artikel-${'panjang'.repeat(23)}`
  const longKeyword = `Z${'keyword'.repeat(25)}`
  fixture.add(longKeyword, articles[7])
  await reload()
  await wait(has('Istilah 01', 'main'))
  await click('Berikutnya', 'nav[aria-label="Halaman glosarium"]')
  await wait(has(longKeyword, 'main'))
  const overflow = async (selector, width, mobile) => {
    const metrics = await js(`(() => {
      const box = ${q(selector)}; const b = box.getBoundingClientRect();
      const overflow = [...box.querySelectorAll('p,h1,h2,li,button,input,fieldset,nav')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width && (r.left < b.left - 1 || r.right > b.right + 1 || (el.tagName !== 'INPUT' && el.scrollWidth > el.clientWidth + 1));
      }).map(el => el.tagName + ':' + el.textContent.trim().slice(0, 40));
      const tooSmall = ${mobile} && [...box.querySelectorAll('button,input')].some(e => e.getClientRects().length && (e.offsetWidth < 44 || e.offsetHeight < 44));
      return { doc: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth, overflow, tooSmall,
        badBounds: b.left < 0 || b.right > innerWidth || (${txt(selector)} === 'dialog[open]' && (b.top < 0 || b.bottom > innerHeight)) };
    })()`)
    assert.ok(metrics.doc <= metrics.viewport && !metrics.badBounds && !metrics.overflow.length && !metrics.tooSmall, `${width} ${selector}: ${JSON.stringify(metrics)}`)
  }
  await mkdir(artifacts, { recursive: true })
  for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
    await viewport(width, height)
    assert.equal(await js(`${q('button[aria-label="Buka navigasi"]')}.getClientRects().length > 0`), width < 1024)
    if (width < 1024) {
      await click('Buka navigasi')
      await wait(`${q('a[href="/glossary"]')}.getBoundingClientRect().left >= 0`)
      assert.ok(await js(`${q('a[href="/glossary"]')}.offsetHeight >= 44`))
      await click('Tutup navigasi')
    }
    await overflow('main', width, width < 1024)
    if (width === 390 || width === 1440) {
      const { data } = await c('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(artifacts, `glossary-${width}.png`), Buffer.from(data, 'base64'))
    }
    await openEditor(`Ubah ${longKeyword}`)
    await wait(has('Panduan Impor 1', dialog))
    await overflow(dialog, width, width < 1024)
    await js(`${q('dialog[open] button[type=submit]')}.scrollIntoView({ block: 'nearest' })`)
    assert.ok(await js(`${q('dialog[open] button[type=submit]')}.getBoundingClientRect().bottom <= innerHeight`))
    if (width === 390 || width === 1440) {
      await js(`${q(dialog)}.scrollTop = 0`)
      const { data } = await c('Page.captureScreenshot', { format: 'png' })
      await writeFile(join(artifacts, `glossary-editor-${width}.png`), Buffer.from(data, 'base64'))
    }
    await key('Escape', 27)
    await wait(`!${q(dialog)}`)
    await click(`Hapus ${longKeyword}`)
    await overflow(dialog, width, width < 1024)
    await key('Escape', 27)
    await wait(`!${q(dialog)}`)
    console.log(`${width}×${height}: list, picker, delete dialog, navigation and overflow OK`)
  }

  await click(`Hapus ${longKeyword}`)
  await click('Hapus keyword', dialog)
  await wait(`!${q(dialog)} && ${has('Istilah 01', 'main')} && !${q('nav[aria-label="Halaman glosarium"]')}`)
  await c('Page.navigate', { url: `${origin}/articles` })
  await wait(`!!${button('Hapus artikel Panduan Impor 1')}`)
  await click('Hapus artikel Panduan Impor 1')
  await click('Ya, hapus', dialog)
  await wait(has('Lepas artikel dari keyword, pindahkan tujuan, atau hapus keyword', dialog))
  await c('Page.navigate', { url: `${origin}/articles/categories` })
  await wait(has('Impor', 'main'))
  await c('Page.navigate', { url: `${origin}/glossary` })
  await wait(has('Istilah 01', 'main'))
  await openEditor('Ubah Istilah 02')
  await click('Lepas artikel', dialog)
  fixture.state.expiredSession = true
  await save()
  await wait(has('Sesi berakhir.', dialog))
  assert.ok(await js(`${valueIs('#glossary-keyword', 'Istilah 02')} && ${has('Belum ada artikel', selection)} && ${q('dialog[open] button[type=submit]')}.disabled`))
  fixture.state.expiredSession = false
  await click('Batal', dialog)
  await wait(`!${q(dialog)}`)
  await openEditor()
  await wait(has('Panduan Impor 1', dialog))
  await js(`${q('dialog[open] li:first-child button')}.click()`)
  await fill('#glossary-keyword', 'Akses')
  fixture.state.allowCms = false
  await save()
  await wait(has('Akun ini tidak memiliki akses CMS.', dialog))
  assert.ok(await js(`${valueIs('#glossary-keyword', 'Akses')} && ${q('dialog[open] button[type=submit]')}.disabled`))
  assert.ok(requests.some(r => r.path.startsWith('/articles?') && new URL(r.path, origin).searchParams.get('page') === '2'))
  for (const r of requests.filter(r => r.path.startsWith('/articles?'))) assert.equal(r.authorization, undefined)
  for (const url of urls) assert.ok(!/^https?:/.test(url) || new URL(url).origin === origin, url)
  console.log('Last-page deletion, article 409, category regression, revoked permission and same-origin requests: OK')
  console.log(`Screenshots: ${artifacts}`)
} finally {
  socket?.close()
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exit = once(chrome, 'exit')
    chrome.kill()
    await exit
  }
  await fixture.stop()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}