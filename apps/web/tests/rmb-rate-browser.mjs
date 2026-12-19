// Run after build with CHROME_BIN. No browser dependency or live provider needed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pages, startRateFixture, startWeb } from './rmb-rate-fixture.mjs'

const chromePath = process.env.CHROME_BIN
if (!chromePath) throw new Error('Set CHROME_BIN to the absolute Chrome/Chromium path')
const artifacts = process.env.RMB_BROWSER_ARTIFACTS ?? join(tmpdir(), 'web-rmb-rate-artifacts')
const profile = await mkdtemp(join(tmpdir(), 'web-rmb-chrome-'))
const integration = process.env.RMB_SMOKE_BACKEND_ORIGIN
const cms = process.env.RMB_SMOKE_CMS_ORIGIN
let fixture, web, chrome
const sockets = []

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  sockets.push(ws)
  await once(ws, 'open')
  let seq = 0
  const pending = new Map()
  const requests = []
  const openedWindows = []
  const hydrationWarnings = []
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id) {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
    } else if (message.method === 'Page.windowOpen') {
      openedWindows.push(message.params)
    } else if (message.method === 'Network.requestWillBeSent') {
      requests.push(message.params.request.url)
    } else if (message.method === 'Runtime.consoleAPICalled') {
      hydrationWarnings.push(...message.params.args.map(arg => arg.value).filter(value => typeof value === 'string' && /hydration.*mismatch/i.test(value)))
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
    const response = await c('Runtime.evaluate', { expression, returnByValue: true, userGesture: true })
    if (response.exceptionDetails) throw new Error(`Browser expression failed: ${expression}: ${response.exceptionDetails.exception?.description}`)
    return response.result.value
  }
  async function wait(expression) {
    for (let attempt = 0; attempt < 180; attempt++) {
      if (await js(expression).catch(() => false)) return
      await delay(30)
    }
    throw new Error(`Browser condition timed out: ${expression}`)
  }
  await c('Page.enable')
  await c('Network.enable')
  await c('Runtime.enable')
  await c('Emulation.setFocusEmulationEnabled', { enabled: true })
  return { c, js, wait, requests, openedWindows, hydrationWarnings }
}

const q = selector => `document.querySelector(${JSON.stringify(selector)})`
const bodyHas = text => `document.body.innerText.includes(${JSON.stringify(text)})`
const rateShown = rate => bodyHas(`Rp ${rate}`)
const fill = (tab, selector, value, event = 'input') => tab.js(`(()=>{const el=${q(selector)};el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}))})()`)
const submit = (tab, page) => tab.js(`${q(`${page.form} button[type=submit]`)}.click()`)
const reset = (tab, page) => tab.js(`${q(`${page.form} button[type=button]`)}.click()`)
const preview = page => q(`${page.form} output`)
const total = (tab, page, text) => tab.wait(`${preview(page)}?.textContent.trim() === ${JSON.stringify(text.replaceAll('.', ','))}`)
const assertNoProvider = tab => assert.ok(tab.requests.every(url => !/^https?:/.test(url) || !/(^|\.)api\.co\.id$/i.test(new URL(url).hostname)))

async function navigate(tab, origin, path, expression) {
  await tab.c('Page.navigate', { url: `${origin}${path}` })
  await tab.wait(`location.href === ${JSON.stringify(`${origin}${path}`)} && document.readyState === 'complete' && (${expression})`)
  await delay(180)
}

const calculate = (tab, page, amount = '1000.00') => fill(tab, page.amount, amount)

async function testFake(tab) {
  const { state } = fixture
  for (const page of pages) {
    const reads = state.reads.length
    await navigate(tab, web.origin, page.path, rateShown('2,931.15'))
    assert.equal(state.reads.length, reads + 1, `${page.path}: SSR only, no hydration refetch`)
    await calculate(tab, page)
    await total(tab, page, 'Rp 3.077.708')
    assert.equal(await tab.js(`!!document.querySelector('time[datetime=${JSON.stringify(state.sourceFetchedAt)}]')`), true)
    assert.equal(state.reads.length, reads + 1)
  }
  const page = pages[2]
  const breakdown = q('#rmb-calculation-breakdown [data-snapshot-version]')
  state.estimatedRate = '2941.15'; state.version = 'fixture:2'
  const reads = state.reads.length
  await tab.js("window.dispatchEvent(new Event('focus'))")
  await delay(250)
  await total(tab, page, 'Rp 3.077.708')
  assert.equal(state.reads.length, reads)
  assert.equal(await tab.js(`${breakdown}.dataset.snapshotVersion`), 'fixture:1')
  await tab.js(`${q('footer a[href="/transfer-rmb"]')}.click()`)
  await tab.wait(`location.pathname === '/transfer-rmb' && ${rateShown('2,941.15')}`)
  await navigate(tab, web.origin, page.path, `${breakdown}?.dataset.snapshotVersion === 'fixture:2'`)
  assert.equal(await tab.js(`!${preview(page)}`), true)
  await calculate(tab, page)
  await total(tab, page, 'Rp 3.088.208')
  await navigate(tab, web.origin, '/', rateShown('2,941.15'))
  const cargo = '#home-cargo-estimator'
  const cargoButton = q(`${cargo} button[type=submit]`)
  const cargoInput = name => `${cargo} [name=${name}]`
  await tab.wait(`${cargoButton}.disabled`)
  for (const [name, value] of [['shipping-price', '12000'], ['length', '100'], ['width', '100'], ['height', '100'], ['box-count', '3']]) {
    await fill(tab, cargoInput(name), value)
    assert.equal(await tab.js(`${cargoButton}.disabled`), true, `missing weight after filling ${name}`)
  }
  await fill(tab, cargoInput('weight'), '0')
  await tab.wait(`${cargoButton}.disabled`)
  await fill(tab, cargoInput('weight'), '2')
  await tab.wait(`!${cargoButton}.disabled`)
  await fill(tab, cargoInput('length'), '')
  await tab.wait(`${cargoButton}.disabled`)
  await fill(tab, '#home-cargo-estimator-cargo-service', 'Air Cargo', 'change')
  await tab.wait(`!${q(cargoInput('length'))} && !${cargoButton}.disabled`)
  await fill(tab, cargoInput('box-count'), '')
  await tab.wait(`${cargoButton}.disabled`)
  await fill(tab, '#home-cargo-estimator-shipping-price', '12000')
  await fill(tab, '#home-cargo-estimator [name=weight]', '2')
  await fill(tab, '#home-cargo-estimator [name=box-count]', '3')
  await tab.wait(`!${cargoButton}.disabled`)
  await tab.wait(bodyHas('72.000'))
  assertNoProvider(tab)
  assert.deepEqual(tab.hydrationWarnings, [])
  console.log('Fake API: all pages use automatic estimates, hydrate without refetch, and pick up rate updates on navigation; cargo remains functional')
}

async function testTransferInputs(tab, page) {
  const { idr } = page
  const select = `${page.form} select`
  const button = q(`${page.form} button[type=submit]`)
  const summaryLabels = `Array.from(${q(page.form)}.querySelectorAll('dl dt'), term => term.firstElementChild?.textContent ?? term.textContent)`
  const referenceOnly = `!${preview(page)} && JSON.stringify(${summaryLabels}) === '["Kurs Referensi"]'`
  const empty = `${q(idr)}.matches(':placeholder-shown') && ${q(page.amount)}.matches(':placeholder-shown') && ${button}.disabled && ${referenceOnly}`
  const setMotion = value => tab.c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
  await setMotion('no-preference')
  const checkHeight = async (direction, duration) => {
    const active = `Array.from(${q(page.form)}.querySelectorAll('.height-reveal')).flatMap(panel => panel.getAnimations().filter(animation => animation.transitionProperty === 'grid-template-rows'))`
    await tab.wait(`${active}.length === 3`)
    const frames = await tab.js(`(() => {
      const animations = ${active};
      const panel = ${preview(page)}.closest('.height-reveal');
      const read = fraction => {
        animations.forEach(animation => { animation.currentTime = animation.effect.getTiming().duration * fraction; });
        const bounds = panel.getBoundingClientRect();
        const output = ${preview(page)};
        return [bounds.height, output.getBoundingClientRect().top - bounds.top, ${q(idr)}.getBoundingClientRect().top];
      };
      animations.forEach(animation => animation.pause());
      const frames = [read(0.25), read(0.75)];
      const durations = animations.map(animation => animation.effect.getTiming().duration);
      animations.forEach(animation => animation.finish());
      return { frames, durations };
    })()`)
    assert.deepEqual(frames.durations, [duration, duration, duration])
    const [[startHeight, startTop, startInput], [endHeight, endTop, endInput]] = frames.frames
    assert.ok((endHeight - startHeight) * direction > 1)
    assert.ok(Math.abs(endTop - startTop) < 1)
    assert.ok(Math.abs(endInput - startInput) < 1)
  }
  await navigate(tab, web.origin, page.path, rateShown('2,941.15'))
  assert.equal(await tab.js(empty), true)
  if (page.path === '/calculator-transfer-rmb') {
    assert.equal(await tab.js(`!${q(`${page.form} h1, ${page.form} h2, ${page.form} h3`)} && ${q(page.form)}.getAttribute('aria-labelledby') === 'rmb-rate-estimator-title'`), true)
  }
  assert.equal(await tab.js(`[${q(idr)}, ${q(page.amount)}].every(input => {
    const placeholder = getComputedStyle(input, '::placeholder');
    return input.parentElement.getAnimations({ subtree: true }).length === 0
      && placeholder.animationName === 'none' && placeholder.color !== 'rgba(0, 0, 0, 0)';
  })`), true, `${page.path}: native placeholders are visible without animation`)
  assert.equal(await tab.js(`${q(select)}.value`), 'Alipay')
  assert.deepEqual(await tab.js(`Array.from(${q(select)}.options, option => option.value)`), ['Alipay', 'Bank of China', 'WeChat Pay', '1688', 'Taobao', 'Alibaba'])
  assert.equal(await tab.js(`(() => {
    const form = ${q(page.form)};
    const linked = [...form.querySelectorAll('[id]'), form];
    return linked.every(el => document.querySelectorAll('#' + CSS.escape(el.id)).length === 1)
      && document.getElementById(form.getAttribute('aria-labelledby')).tagName === ${JSON.stringify(page.heading)}
      && [...form.querySelectorAll('label')].every(label => form.contains(label.control))
      && [...form.querySelectorAll('[aria-describedby]')].every(input => form.contains(document.getElementById(input.getAttribute('aria-describedby'))));
  })()`), true)
  const reads = fixture.state.reads.length
  await fill(tab, page.amount, '110')
  await checkHeight(1, 500)
  await tab.wait(`${q(idr)}.value === '323,527'`)
  await fill(tab, idr, '1000000')
  await tab.wait(`${q(idr)}.value === '1,000,000' && ${q(page.amount)}.value === '340.00'`)
  assert.equal(await tab.js(`getComputedStyle(${q(idr)}).textAlign === 'right' && getComputedStyle(${q(page.amount)}).textAlign === 'right'`), true)
  await total(tab, page, 'Rp 1.147.049')
  assert.deepEqual(await tab.js(summaryLabels), ['Nominal RMB', 'Kurs Referensi', 'Biaya Admin'])
  assert.equal(await tab.js(`${preview(page)}.htmlFor.value`), `${idr.slice(1)} ${page.amount.slice(1)}`)
  await fill(tab, idr, '')
  await tab.wait(empty)
  await fill(tab, idr, '1000000')
  await total(tab, page, 'Rp 1.147.049')
  await fill(tab, idr, '1000000.1')
  await fill(tab, page.amount, '340.001')
  assert.equal(await tab.js(`${q(idr)}.value`), '1,000,000')
  assert.equal(await tab.js(`${q(page.amount)}.value`), '340.00')
  assert.equal(fixture.state.reads.length, reads, 'typing only uses the current rate snapshot')
  const opened = tab.openedWindows.length
  await fill(tab, select, 'Taobao', 'change')
  await tab.wait(`!${q(`${page.form} .height-reveal-enter-active`)}`)
  await reset(tab, page)
  await checkHeight(-1, 440)
  await tab.wait(empty)
  await setMotion('reduce')
  assert.equal(await tab.js(`${q(select)}.value`), 'Alipay')
  for (const [selector, currency] of [[idr, 'IDR'], [page.amount, 'RMB']]) {
    assert.equal(await tab.js(`${q(selector)}.placeholder`), `Masukkan nominal ${currency}....`)
    assert.equal(await tab.js(`${q(selector)}.value`), '')
    await tab.js(`${q(selector)}.focus()`)
    await tab.c('Input.insertText', { text: '110' })
    await tab.wait(`${q(selector)}.value === '110' && !${button}.disabled`)
    assert.equal(await tab.js(`getComputedStyle(${preview(page)}.closest('.height-reveal')).transitionDuration`), '0s')
    await reset(tab, page)
    await tab.wait(`${q(idr)}.value === '' && ${q(page.amount)}.value === '' && ${button}.disabled`)
  }
  await tab.js(`${q(page.form)}.requestSubmit()`)
  await fill(tab, page.amount, '0.00')
  await tab.wait(`${button}.disabled && ${referenceOnly}`)
  await tab.js(`${q(page.form)}.requestSubmit()`)
  assert.equal(tab.openedWindows.length, opened)

  await fill(tab, idr, '1000000')
  await fill(tab, select, 'WeChat Pay', 'change')
  await tab.wait(`!${button}.disabled`)
  await submit(tab, page)
  for (let attempt = 0; attempt < 100 && tab.openedWindows.length === opened; attempt++) await delay(30)
  assert.equal(tab.openedWindows.length, opened + 1)
  const { url, windowName, userGesture } = tab.openedWindows.at(-1)
  const draft = new URL(url)
  assert.equal(`${draft.origin}${draft.pathname}`, 'https://wa.me/6281323459722')
  const [date, time] = new Date(Date.parse(fixture.state.sourceFetchedAt) + 7 * 60 * 60 * 1000).toISOString().split('T')
  const update = `${date.slice(2).split('-').reverse().join('-')}. ${time.slice(0, 2)}. ${time.slice(3, 5)}`
  assert.equal(draft.searchParams.get('text'), [
    'Halo, saya ingin mengajukan Transfer RMB dengan rincian simulasi berikut:',
    '',
    '•⁠  ⁠Nilai Konversi: Rp 1,000,000',
    '•⁠  ⁠Nominal Diterima: ¥ 340.00',
    '•⁠  ⁠Akun Tujuan: WeChat Pay',
    `•⁠  ⁠Kurs Referensi: Rp 2,941.15 / ¥1 (${update})`,
    '•⁠  ⁠Biaya Admin: Rp 147,058',
    '•⁠  ⁠Total Pembayaran: Rp 1,147,049',
    '',
    'Mohon konfirmasi kurs berlaku dan instruksi pembayarannya. Terima kasih. ETH-WB',
  ].join('\n'))
  assert.equal(windowName, '_blank')
  assert.equal(userGesture, true)
  assert.equal(await tab.js('location.pathname'), page.path, 'calculator stays open in its original tab')
  assert.equal(await tab.js(`${q(idr)}.value`), '1,000,000')
  await total(tab, page, 'Rp 1.147.049')
  assert.equal(fixture.state.reads.length, reads, 'opening the draft must not request a new rate')
  assert.equal(await tab.js(`!${bodyHas('Hasil estimasi;')} && !${bodyHas('Menghitung…')}`), true)

  try {
    for (const [mode, message] of [['unavailable', 'belum tersedia'], ['expired', 'belum diperbarui'], ['disconnect', 'gagal dimuat']]) {
      fixture.state.mode = mode
      await navigate(tab, web.origin, page.path, bodyHas(`Kurs estimasi ${message}`))
      assert.equal(await tab.js(`${button}.disabled && ${referenceOnly}`), true)
      await tab.js(`${q(page.form)}.requestSubmit()`)
      assert.equal(tab.openedWindows.length, opened + 1, 'missing rates must not produce a draft')
    }
  } finally {
    fixture.state.mode = 'ok'
  }
  console.log(`${page.path}: IDs, accounts, default/reset, two-way preview, validation, rate errors, and prefilled WhatsApp draft OK`)
}

async function testWorkflowScroll(tab) {
  const hash = '#rmb-transfer-workflow'
  const path = '/transfer-rmb'
  const target = q(hash)
  const atTarget = `Math.abs(${target}.getBoundingClientRect().top - ${q('header')}.getBoundingClientRect().bottom) <= 2`
  for (const [width, motion] of [[390, 'no-preference'], [1440, 'no-preference'], [390, 'reduce']]) {
    await tab.c('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false })
    await tab.c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] })
    await navigate(tab, web.origin, path, `!!${target}`)
    await tab.js(`(() => {
      const link = [...document.querySelectorAll('a[href="${hash}"]')].find(link => link.getClientRects().length);
      window.scrollTo({ top: 0, behavior: 'instant' });
      window.__workflowScroll = { start: scrollY, samples: [] };
      const sample = () => {
        window.__workflowScroll.samples.push(scrollY);
        if (window.__workflowScroll.samples.length < 60) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      link.click();
    })()`)
    await tab.wait(`location.hash === '${hash}' && (${atTarget})`)
    const intermediate = await tab.js(`window.__workflowScroll.samples.filter(y => y > window.__workflowScroll.start + 2 && y < scrollY - 2).length`)
    assert.equal(intermediate > 1, motion === 'no-preference', `${width}px: ${motion} scroll behavior`)
  }
  await navigate(tab, web.origin, path + hash, `!!${target}`)
  await tab.wait(atTarget)
  await tab.c('Emulation.setEmulatedMedia', { features: [] })
  console.log('Transfer RMB workflow: smooth scroll on mobile and desktop, sticky header offset, reduced motion and direct hash OK')
}

async function matrix(tab) {
  await mkdir(artifacts, { recursive: true })
  const { state } = fixture
  for (const [i, page] of pages.entries()) {
    await navigate(tab, web.origin, page.path, rateShown('2,941.15'))
    for (const [width, height] of [[320, 800], [390, 844], [768, 900], [1023, 900], [1024, 900], [1280, 900], [1440, 900], [1280, 540]]) {
      await tab.c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      const normal = 'Rp 3.088.208'
      if (page.idr) {
        const select = `${page.form} select`
        await fill(tab, select, 'Bank of China', 'change')
        await fill(tab, page.idr, '1000000')
        await tab.wait(`${q(page.amount)}.value === '340.00'`)
        await total(tab, page, 'Rp 1.147.049')
        await reset(tab, page)
        await tab.wait(`${q(select)}.value === 'Alipay' && ${q(page.idr)}.value === '' && ${q(page.amount)}.value === '' && ${q(`${page.form} button[type=submit]`)}.disabled`)
        await tab.wait(`!${preview(page)}`)
        await tab.c('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true })
        const headingStyle = await tab.js(`(() => {
          const heading = card => document.getElementById(card.getAttribute('aria-labelledby'));
          const typography = style => [style.fontSize, style.fontWeight, style.lineHeight, style.color];
          const spacing = style => [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft, style.backgroundColor];
          const transfer = getComputedStyle(heading(${q(page.form)}));
          const cargoHeading = ${q('#home-cargo-estimator')} ? heading(${q('#home-cargo-estimator')}) : null;
          return {
            transfer: [...typography(transfer), ...spacing(transfer)],
            cargo: cargoHeading ? [...typography(getComputedStyle(cargoHeading)), ...spacing(getComputedStyle(cargoHeading.parentElement))] : null,
          };
        })()`)
        if (page.path === '/') {
          assert.deepEqual(headingStyle.transfer, headingStyle.cargo, `${width}: Home card headers match`)
          assert.deepEqual(await tab.js(`[${q(page.form)}, ${q('#home-cargo-estimator')}, ${q('#home-cargo-estimator form')}].map(element => getComputedStyle(element).backgroundColor)`),
            Array(3).fill('rgb(255, 255, 255)'), `${width}: Home cards have white backgrounds`)
        } else if (page.path === '/transfer-rmb') {
          const horizontalPadding = width >= 640 ? '24px' : '16px'
          assert.equal(headingStyle.transfer[0], width >= 1024 ? '20px' : '17px')
          assert.deepEqual(headingStyle.transfer.slice(4, 8), ['16px', horizontalPadding, '16px', horizontalPadding])
        }
        if (page.path === '/' && width >= 1024) {
          assert.equal(await tab.js(`(() => {
            const transfer = ${q(page.form)}.getBoundingClientRect();
            const cargo = ${q('#home-cargo-estimator')}.getBoundingClientRect();
            return Math.abs(transfer.top - cargo.top) < 1 && Math.abs(transfer.bottom - cargo.bottom) < 1;
          })()`), true, `${width}: empty Home cards align after Reset`)
        }
        assert.equal(await tab.js(`(() => {
          const canvas = document.createElement('canvas').getContext('2d');
          return [${q(page.idr)}, ${q(page.amount)}].every(input => {
            const measure = () => {
              const text = getComputedStyle(input);
              const placeholder = getComputedStyle(input, '::placeholder');
              const { x, y, width, height } = input.getBoundingClientRect();
              return [text.fontSize, text.lineHeight, placeholder.fontSize, placeholder.lineHeight, x, y, width, height];
            };
            input.blur();
            const before = measure();
            input.focus({ preventScroll: true });
            const after = measure();
            const style = getComputedStyle(input, '::placeholder');
            canvas.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
            const fits = input.matches(':placeholder-shown') && getComputedStyle(input).textAlign === 'right'
              && style.fontSize === '18px' && style.fontStyle === 'italic'
              && canvas.measureText(input.placeholder).width <= input.clientWidth;
            const borderless = (() => {
              const text = getComputedStyle(input);
              return text.outlineStyle === 'none' && text.boxShadow === 'none'
                && ['Top', 'Right', 'Bottom', 'Left'].every(side => text['border' + side + 'Width'] === '0px');
            })();
            input.blur();
            return fits && borderless && before.every((value, index) => Object.is(value, after[index]));
          });
        })()`), true, `${page.path} ${width}: both placeholders fit and stay in place on focus`)
      }
      await calculate(tab, page, '1000.00')
      await total(tab, page, normal, 'fixture:2')
      if (page.idr) assert.equal(await tab.js(`${q(page.idr)}.value`), '2,941,150')
      const metrics = () => tab.js(`(()=>{
        const root=${q(page.form)}, scope=${q(page.section)};
        const hasOverflow=el=>el.scrollWidth>el.clientWidth+1;
        const boxes=[root, root.querySelector('output'), ...scope.querySelectorAll('time, [role=status]'), ...(document.querySelector('#rmb-calculation-breakdown')?.querySelectorAll('dl, dd') ?? [])].filter(Boolean);
        return { doc:hasOverflow(document.documentElement), overflow:boxes.filter(el=>el.getClientRects().length&&hasOverflow(el)).map(el=>el.outerHTML.slice(0,160)), hamburger:!!document.querySelector('[aria-label="Buka menu navigasi"]').getClientRects().length, controls:[...root.querySelectorAll('input, select, button')].map(el=>{const r=el.getBoundingClientRect();return [r.width,r.height]}) };
      })()`)
      const normalMetrics = await metrics()
      assert.equal(normalMetrics.doc, false, `${page.path} ${width} document overflow`)
      assert.deepEqual(normalMetrics.overflow, [], `${page.path} ${width} normal overflow`)
      assert.equal(normalMetrics.hamburger, width < 1024)
      assert.ok(normalMetrics.controls.every(([w, h]) => w >= 44 && h >= 44), JSON.stringify({ width, path: page.path, normalMetrics }))
      if (page.idr) {
        const idr = q(page.idr)
        const rmb = q(page.amount)
        const cardShadow = `getComputedStyle(${q(page.form)}).boxShadow`
        const idleShadow = await tab.js(`document.activeElement.blur(); ${cardShadow}`)
        assert.equal(idleShadow === 'none', page.path === '/', `${page.path} ${width}: idle card shadow`)
        await tab.js(`${idr}.focus()`)
        await tab.wait(`document.activeElement === ${idr} && getComputedStyle(${idr}).fontSize === '20px'`)
        const focusedShadow = await tab.js(cardShadow)
        assert.notEqual(focusedShadow, 'none', `${page.path} ${width}: focused card has a shadow`)
        if (page.path !== '/') assert.equal(focusedShadow, idleShadow)
        assert.equal(await tab.js(`getComputedStyle(${idr}.parentElement).boxShadow`), 'none')
        await tab.c('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
        await tab.c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
        await tab.wait(`document.activeElement === ${rmb} && getComputedStyle(${rmb}).fontSize === '20px' && getComputedStyle(${rmb}).outlineStyle === 'none'`)
        assert.equal(await tab.js(`getComputedStyle(${rmb}.parentElement).boxShadow`), 'none')
      } else {
        await tab.js(`${q(page.amount)}.focus()`)
      }
      await tab.c('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      await tab.c('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      assert.equal(await tab.js(`document.activeElement === ${q(`${page.form} select`)} && getComputedStyle(document.activeElement).boxShadow !== 'none'`), true, `${page.path} ${width} tab focus`)
      if (page.path === '/') {
        const cargo = q('#home-cargo-estimator')
        const card = q(page.form)
        const focusedShadow = await tab.js(`getComputedStyle(${card}).boxShadow`)
        assert.equal(await tab.js(`getComputedStyle(${card}).boxShadow === 'none'`), false, `${width}: shadow stays while tabbing within the card`)
        assert.equal(await tab.js(`(() => {
          const control = ${cargo}.querySelector('select');
          control.focus({ preventScroll: true });
          return document.activeElement === control && getComputedStyle(${card}).boxShadow === 'none'
            && getComputedStyle(${cargo}).boxShadow === ${JSON.stringify(focusedShadow)};
        })()`), true, `${width}: the shadow follows focus from RMB to cargo`)
        assert.equal(await tab.js(`(() => {
          document.activeElement.blur();
          const buttonStyles = [${card}, ${cargo}].map(element => getComputedStyle(element.querySelector('button[type=submit]')));
          return getComputedStyle(${cargo}).boxShadow === 'none'
            && ['height', 'borderRadius', 'fontSize', 'fontWeight', 'backgroundColor'].every(key => buttonStyles[0][key] === buttonStyles[1][key])
            && buttonStyles[1].opacity === '0.5';
        })()`), true, `${width}: cargo has no idle shadow and matches the RMB button style`)
      }
      if (width === 390 || width === 1440) {
        await tab.js(`${q(page.form)}.scrollIntoView({block:'center',behavior:'instant'}); document.activeElement.blur()`)
        await delay(140)
        const shot = await tab.c('Page.captureScreenshot', { format: 'png' })
        await writeFile(join(artifacts, `${['home', 'transfer', 'calculator'][i]}-${width}.png`), Buffer.from(shot.data, 'base64'))
      }
      if (page.path === '/') {
        await calculate(tab, page, '99999999.99')
        await total(tab, page, 'Rp 294.115.147.028')
        await calculate(tab, page, '999999999.99')
        assert.equal(await tab.js(`${q(page.amount)}.value`), '99,999,999.99', `${width}: Home rejects an eleventh RMB digit`)
        await total(tab, page, 'Rp 294.115.147.028')
      } else {
        await calculate(tab, page, '999999999999999999999.99')
        await total(tab, page, 'Rp 2.941.150.000.000.000.000.147.028')
      }
      assert.deepEqual((await metrics()).overflow, [], `${page.path} ${width} long number overflow`)
      state.mode = 'disconnect'
      const error = bodyHas('Kurs estimasi gagal dimuat')
      await navigate(tab, web.origin, page.path, error)
      const errorMetrics = await metrics()
      assert.equal(errorMetrics.doc, false)
      assert.deepEqual(errorMetrics.overflow, [], `${page.path} ${width} error overflow`)
      state.mode = 'ok'
      await navigate(tab, web.origin, page.path, rateShown('2,941.15'))
      console.log(`${page.path} ${width}×${height}: overflow=0, wrapping/focus/touch/nav OK`)
    }
  }
  assertNoProvider(tab)
  assert.deepEqual(tab.hydrationWarnings, [])
}

async function testIntegration(tab, cmsTab) {
  const page = pages[2]
  const read = async () => (await (await fetch(`${integration}/rmb-rate`)).json()).data
  const before = await read()
  assert.equal(before.estimatedRate, '2931.15')
  await navigate(tab, web.origin, page.path, rateShown('2,931.15'))
  await calculate(tab, page)
  await total(tab, page, 'Rp 3.077.708')
  await navigate(cmsTab, cms, '/login', `!!${q('#email')}`)
  await fill(cmsTab, '#email', process.env.RMB_SMOKE_CMS_EMAIL)
  await fill(cmsTab, '#password', process.env.RMB_SMOKE_CMS_PASSWORD)
  await cmsTab.js(`${q('form button[type=submit]')}.click()`)
  await cmsTab.wait("location.pathname === '/dashboard'")
  await navigate(cmsTab, cms, '/kurs', `${q('#rmb-margin')}?.value === '90'`)
  await fill(cmsTab, '#rmb-margin', '100')
  await cmsTab.js(`${q('form button[type=submit]')}.click()`)
  await cmsTab.wait(bodyHas('Margin tersimpan: 100'))
  assert.equal(await cmsTab.js(bodyHas('berhasil disimpan')), false)
  await navigate(cmsTab, cms, '/kurs', `${q('#rmb-margin')}?.value === '100'`)
  const after = await read()
  assert.equal(after.estimatedRate, '2941.15')
  assert.equal(after.adminFeeRmb, '50.00')
  assert.equal(after.sourceFetchedAt, before.sourceFetchedAt)
  assert.equal(after.validUntil, before.validUntil)
  assert.notEqual(after.snapshotVersion, before.snapshotVersion)
  await total(tab, page, 'Rp 3.077.708')
  for (const other of pages) {
    await navigate(tab, web.origin, other.path, rateShown('2,941.15'))
    await calculate(tab, other)
    await total(tab, other, 'Rp 3.088.208')
  }
  assertNoProvider(tab); assertNoProvider(cmsTab)
  console.log('NestJS/PostgreSQL: CMS login/save/reload 90→100; public rate 2931.15→2941.15, new version, source/validity/admin unchanged; old total stable then new total on all pages')
}

try {
  if (!integration) fixture = await startRateFixture()
  web = await startWeb(integration ?? fixture.backendOrigin)
  chrome = spawn(chromePath, ['--headless', '--no-first-run', '--disable-background-networking', '--host-resolver-rules=MAP wa.me ~NOTFOUND', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome did not start')), 10_000)
    chrome.once('error', error => { clearTimeout(timer); reject(error) })
    chrome.stderr.on('data', chunk => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) { clearTimeout(timer); resolve(`http://${new URL(match[1]).host}`) }
    })
  })
  const [target] = (await (await fetch(`${origin}/json/list`)).json()).filter(target => target.type === 'page')
  const tab = await connect(target)
  const { product } = await tab.c('Browser.getVersion')
  console.log(product)
  if (integration) {
    const other = await (await fetch(`${origin}/json/new?about:blank`, { method: 'PUT' })).json()
    await testIntegration(tab, await connect(other))
  } else {
    await testFake(tab)
    for (const page of pages) await testTransferInputs(tab, page)
    await testWorkflowScroll(tab)
    await matrix(tab)
    console.log(`Screenshots: ${artifacts}`)
  }
} finally {
  for (const socket of sockets) socket.close()
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = once(chrome, 'exit'); chrome.kill(); await exited
  }
  await web?.stop()
  await fixture?.stop()
  await rm(profile, { recursive: true, force: true })
}