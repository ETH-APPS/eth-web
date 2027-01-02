// Run against a built CMS and a synthetic API on loopback.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fixtureEmail, fixturePassword, startDashboardFixture, updatedAt } from './dashboard-fixture.mjs'

const chromeBin = process.env.CHROME_BIN
if (!chromeBin) throw new Error('Set CHROME_BIN to Chrome/Chromium')
const artifacts = process.env.DASHBOARD_BROWSER_ARTIFACTS ?? join(tmpdir(), 'cms-dashboard-consumer-artifacts')
const fixture = await startDashboardFixture()
const profile = await mkdtemp(join(tmpdir(), 'cms-dashboard-chrome-'))
const chrome = spawn(chromeBin, ['--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let ws
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome did not start')), 10_000)
    chrome.once('error', error => { clearTimeout(timer); reject(error) })
    chrome.stderr.on('data', chunk => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) { clearTimeout(timer); resolve(`http://${new URL(match[1]).host}`) }
    })
  })
  const target = (await (await fetch(`${endpoint}/json/list`)).json()).find(item => item.type === 'page')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await once(ws, 'open')
  let seq = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    pending.get(message.id)?.(message)
    pending.delete(message.id)
  }
  function c(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, result => result.error ? reject(new Error(`${method}: ${result.error.message}`)) : resolve(result.result))
      ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async function js(expression) {
    const result = await c('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? expression)
    return result.result.value
  }
  async function wait(expression) {
    for (let i = 0; i < 160; i++) {
      if (await js(expression).catch(() => false)) return
      await delay(40)
    }
    throw new Error(`Timed out: ${expression}\n${await js('document.body.innerText.slice(-1800)')}`)
  }
  const q = selector => `document.querySelector(${JSON.stringify(selector)})`
  const visible = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(el => el.getClientRects().length)`
  const text = value => `document.querySelector('main')?.innerText.includes(${JSON.stringify(value)})`
  const button = name => `[...document.querySelectorAll('main button')].find(el => el.textContent.trim() === ${JSON.stringify(name)} && el.getClientRects().length)`
  const link = href => `main a[href=${JSON.stringify(href)}]`
  const click = async selector => { await wait(`!!${visible(selector)}`); await js(`${visible(selector)}.click()`) }
  const fill = (selector, value) => js(`{ const el = ${q(selector)}; el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); }`)
  const key = async (key, code = key) => {
    const windowsVirtualKeyCode = { Tab: 9, Enter: 13, Escape: 27 }[key]
    await c('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, ...(key === 'Enter' ? { text: '\r' } : {}) })
    await c('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode })
  }
  const navigate = path => c('Page.navigate', { url: fixture.origin + path })
  const summary = () => wait(`location.pathname === '/dashboard' && ${text('Panduan penulis lain')}`)
  const totals = () => js(`[...document.querySelectorAll('main dl[aria-label="Total konten semua penulis"] dd')].map(el => el.textContent.trim())`)
  const addTag = 'main a[href*="add=tag"]'
  const draftDelete = 'main button[aria-label="Hapus artikel Tanpa judul"]'

  await c('Page.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  await navigate('/dashboard')
  await wait(`location.pathname === '/login' && !!${q('#email')}`)
  fixture.scenario.delay = 600
  await fill('#email', fixtureEmail)
  await fill('#password', fixturePassword)
  await js(`${q('form button[type=submit]')}.click()`)
  await wait(text('Memuat data dashboard'))
  assert.deepEqual(await totals(), [])
  await summary()
  fixture.scenario.delay = 0
  assert.deepEqual(await totals(), ['3', '1', '1', '10'])
  assert.ok(await js(`(async () => {
    const panel = document.querySelector('[aria-labelledby="dashboard-actions-title"]');
    const background = getComputedStyle(panel).backgroundImage;
    if (!background.includes('/dashboard-quick-actions.png')) return false;
    const image = new Image();
    image.src = '/dashboard-quick-actions.png';
    await image.decode();
    return image.naturalWidth > 0;
  })()`), 'renders the local Quick Actions banner')
  await wait(`[...document.querySelectorAll('main [aria-label="Sampul tidak tersedia"]')].filter(el => el.getClientRects().length).length === 2`)
  assert.ok(await js(`${visible('main img[alt="Sampul panduan"]')}.naturalWidth > 0`))
  assert.ok(await js(text('+3 tag lainnya')))
  assert.ok(await js(text('Tanpa kategori')))
  assert.ok(await js(text('Draft “Tanpa judul” disimpan')))
  assert.equal(await js(`Boolean(${q('main a[target="_blank"]')})`), false)
  for (const href of ['/articles/article/edit?revision=1', '/articles/scheduled/edit?cms=1', '/articles/draft/edit?draft=1', '/articles/create', '/articles/banners/create'])
    assert.ok(await js(`!!${q(link(href))}`), href)

  await js(`${q('[aria-label="Tutup notifikasi"]')}?.click()`)
  await mkdir(artifacts, { recursive: true })
  for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
    await c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await wait(`innerWidth === ${width} && innerHeight === ${height}`)
    await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    const metrics = await js(`(() => {
      const main = document.querySelector('main');
      const controls = [...main.querySelectorAll('a,button')].filter(el => el.getClientRects().length);
      const inside = [...main.querySelectorAll('section, li, a, button')].filter(el => el.getClientRects().length).every(el => {
        const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1;
      });
      return { fits: document.documentElement.scrollWidth <= innerWidth && inside, targets: controls.every(el => el.offsetHeight >= 44 && el.offsetWidth >= 44), hamburger: !!document.querySelector('[aria-label="Buka navigasi"]').offsetWidth };
    })()`)
    assert.deepEqual(metrics, { fits: true, targets: true, hamburger: width < 1024 }, `${width}×${height}`)
    const articlePanel = 'section[aria-labelledby="dashboard-articles-title"]'
    assert.equal(await js(`Boolean(${visible(`${articlePanel} table`)})`), width >= 1280, `desktop rows at ${width}px`)
    const updated = visible(`${articlePanel} time[datetime="${updatedAt}"]`)
    assert.equal(await js(`${updated}.textContent.trim()`), '1 Jan 2027', `date without time at ${width}px`)
    if (width >= 1280) {
      const statusGap = await js(`(() => {
        const date = ${updated};
        const badge = date.closest('td').nextElementSibling.querySelector('span');
        return badge.getBoundingClientRect().left - date.getBoundingClientRect().right;
      })()`)
      assert.ok(statusGap >= 16, `date/status gap at ${width}px: ${statusGap}`)
    }
    const actions = await js(`(() => {
      const edit = ${visible(`${articlePanel} a[aria-label^="Ubah artikel"]`)};
      const group = edit.parentElement;
      const icons = [...group.querySelectorAll('svg')].map(svg => svg.getBoundingClientRect());
      const cell = edit.closest('td');
      return { iconGap: icons.length === 2 ? icons[1].left - icons[0].right : null, columnWidth: cell?.getBoundingClientRect().width ?? null };
    })()`)
    assert.equal(actions.iconGap, width >= 1280 ? 30 : 32, `edit/delete spacing at ${width}px`)
    if (width >= 1280) assert.equal(actions.columnWidth, 92, `action column width at ${width}px`)
    const truncation = await js(`(() => {
      const panel = ${q(articlePanel)};
      const fields = [...panel.querySelectorAll('h3.truncate, p.truncate')].filter(el => el.getClientRects().length);
      return fields.length === 6 && fields.every(el => {
        const style = getComputedStyle(el);
        return style.textOverflow === 'ellipsis' && style.whiteSpace === 'nowrap' && style.overflowX === 'hidden';
      });
    })()`)
    assert.ok(truncation, `single-line title and summary at ${width}px`)
    await js(`${q(link('/articles/create'))}.focus()`)
    await key('Tab')
    assert.equal(await js('document.activeElement.getAttribute("href")'), '/articles/banners/create')
    await js(`${visible(draftDelete)}.focus()`)
    await key('Enter')
    await wait(`!!${q('dialog[open]')}`)
    assert.equal(await js('document.activeElement.textContent.trim()'), 'Batal')
    assert.ok(await js(`(() => { const r = ${q('dialog[open]')}.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })()`))
    await key('Escape')
    await wait(`!${q('dialog[open]')}`)
    assert.equal(await js(`document.activeElement === ${visible(draftDelete)}`), true)
    if (width === 390 || width === 1440) {
      await js('document.activeElement.blur(); scrollTo(0, 0)')
      await wait(`!document.querySelector('[data-sonner-toast]')`)
      const { cssContentSize } = await c('Page.getLayoutMetrics')
      const { data } = await c('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: cssContentSize.height, scale: 1 } })
      await writeFile(join(artifacts, `dashboard-${width}.png`), Buffer.from(data, 'base64'))
    }
    console.log(`${width}×${height}: overflow, 44px targets, breakpoint, Tab and dialog keyboard OK`)
  }

  await click(link('/dashboard/articles'))
  await wait(`location.pathname === '/dashboard/articles' && ${text('Panduan penulis lain')}`)
  assert.ok(fixture.reads.some(({ route }) => route === 'GET /cms/dashboard/articles?page=1'))
  await click(link('/dashboard'))
  await summary()
  await click(link('/dashboard/changes'))
  await wait(`location.pathname === '/dashboard/changes' && !!${q(link('/dashboard/changes?page=2'))}`)
  await click(link('/dashboard/changes?page=2'))
  await wait(text('Halaman 2 dari 2'))
  assert.ok(fixture.reads.some(({ route }) => route === 'GET /cms/dashboard/changes?page=2'))
  await click(link('/dashboard'))
  await summary()

  await click(addTag)
  await wait(`location.pathname === '/articles/categories' && document.activeElement.closest('form')?.getAttribute('aria-label') === 'Buat tag'`)
  await fill('form[aria-label="Buat tag"] input', 'Tag dari dashboard')
  await js(`${q('form[aria-label="Buat tag"] button[type=submit]')}.click()`)
  await wait(text('Tag dari dashboard'))
  await click('header a[href="/dashboard"]')
  await summary()
  await wait(text('+4 tag lainnya'))
  await click('main a[href*="add=category"]')
  await wait(`document.activeElement.closest('form')?.getAttribute('aria-label') === 'Buat kategori'`)
  await click('header a[href="/dashboard"]')
  await summary()

  await click('main button[aria-label="Hapus artikel Panduan penulis lain"]')
  await js(`${button('Ya, hapus')}.click()`)
  await wait(text('Artikel masih digunakan di Glosarium'))
  await key('Escape')
  fixture.scenario.glossaryConflict = false
  await click('main button[aria-label="Hapus artikel Panduan penulis lain"]')
  await js(`${button('Ya, hapus')}.click()`)
  await wait(`!${text('Panduan penulis lain')} && ${text('Tanpa judul')}`)
  await click(draftDelete)
  await js(`${button('Ya, hapus')}.click()`)
  await wait(`!${text('Tanpa judul')} && ${text('Artikel terjadwal')}`)
  assert.deepEqual(fixture.deletes, ['DELETE /cms/articles/article', 'DELETE /cms/articles/article', 'DELETE /cms/article-drafts/draft'])
  assert.deepEqual(await totals(), ['1', '1', '1', '11'])

  fixture.scenario.failure = 503
  await navigate('/dashboard')
  await wait(text('Data dashboard belum dapat dimuat'))
  assert.deepEqual(await totals(), [])
  fixture.scenario.failure = 0
  fixture.scenario.empty = true
  await js(`${button('Coba lagi')}.click()`)
  await wait(text('Belum ada artikel atau draft baru'))
  assert.deepEqual(await totals(), ['0', '0', '0', '0'])
  for (const empty of ['Belum ada kategori.', 'Belum ada tag.', 'Tidak ada perubahan di halaman ini.']) assert.ok(await js(text(empty)))
  console.log(`Dashboard actions, pagination, mutation/refetch, failure and empty state OK. Screenshots: ${artifacts}`)
} finally {
  ws?.close()
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = once(chrome, 'exit')
    chrome.kill()
    await exited
  }
  await fixture.stop()
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}