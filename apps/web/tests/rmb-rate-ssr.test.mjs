import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { pages, startRateFixture, startWeb } from './rmb-rate-fixture.mjs'

let fixture
let web
before(async () => {
  fixture = await startRateFixture()
  web = await startWeb(fixture.backendOrigin)
})
after(async () => { await web?.stop(); await fixture?.stop() })

const get = path => fetch(`${web.origin}${path}`, { headers: { accept: 'application/json' } })

test('public fixed-path BFF returns one envelope and never forwards credentials or query', async () => {
  const response = await fetch(`${web.origin}/api/rmb-rate?url=https://ignored.example.test`, {
    headers: { authorization: 'Bearer browser-fixture', cookie: 'fake=fixture', 'x-api-key': 'browser-fixture' },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const envelope = await response.json()
  assert.equal(envelope.request_id, 'rmb-fixture')
  assert.equal(envelope.data.estimatedRate, '2931.15')
  assert.deepEqual(fixture.state.reads, [{ authorization: false, cookie: false, key: false }])
})

test('BFF preserves both 503 envelopes, 500 status, and maps disconnect to 502', async () => {
  try {
    for (const [mode, status, code] of [['unavailable', 503, 'RMB_RATE_UNAVAILABLE'], ['expired', 503, 'RMB_RATE_EXPIRED'], ['error', 500, 'INTERNAL_SERVER_ERROR'], ['disconnect', 502]]) {
      fixture.state.mode = mode
      const reads = fixture.state.reads.length
      const response = await get('/api/rmb-rate')
      assert.equal(response.status, status)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.equal(fixture.state.reads.length, reads + 1)
      if (code) assert.deepEqual((await response.json()).data, { request_id: 'rmb-fixture', error: { code, message: 'fixture upstream error' } })
    }
  } finally { fixture.state.mode = 'ok' }
})

test('each page SSRs rate using one uncached read; shared cards show the source timestamp', async () => {
  for (const { path, title, form, idr, amount } of pages) {
    const reads = fixture.state.reads.length
    const response = await fetch(`${web.origin}${path}`, { headers: { accept: 'text/html' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const html = (await response.text()).split('</body>')[0]
    assert.ok(html.includes(title))
    assert.match(html, idr ? /Rp 2,931\.15/ : /Rp 2\.931,15(?!,00)/)
    assert.equal(html.includes(`<time datetime="${fixture.state.sourceFetchedAt}"`), Boolean(idr))
    if (idr) {
      const card = html.match(new RegExp(`<form\\b[^>]*\\bid="${form.slice(1)}"[^>]*>[\\s\\S]*?</form>`))?.[0]
      assert.ok(card)
      assert.match(card, /Kurs Referensi/)
      assert.match(card, /Kurs acuan BCA per ¥ 1/)
      if (path === '/calculator-transfer-rmb') {
        assert.match(card, /aria-labelledby="rmb-rate-estimator-title"/)
        assert.doesNotMatch(card, /<h[1-6]\b|Hitung Transfer/)
      }
      assert.doesNotMatch(card, /Nominal RMB|Biaya Admin|Total Pembayaran|<output\b/)
      for (const [selector, currency] of [[idr, 'IDR'], [amount, 'RMB']]) {
        const input = html.match(new RegExp(`<input\\b[^>]*\\bid="${selector.slice(1)}"[^>]*>`))?.[0]
        assert.ok(input?.includes('value=""'))
        assert.ok(input?.includes(`placeholder="Masukkan nominal ${currency}...."`))
      }
    }
    assert.doesNotMatch(html, /Sumber:|Sumber perhitungan:|Sumber simulasi:/)
    if (path === '/calculator-transfer-rmb') assert.match(html, /data-snapshot-version="fixture:1"[^>]*>Rp 3\.077\.708</)
    assert.ok(!html.includes(fixture.backendOrigin))
    assert.doesNotMatch(html, /API_CO_ID_KEY|use\.api\.co\.id|Rp 2\.700/)
    assert.equal(fixture.state.reads.length, reads + 1)
  }
})

test('initial unavailable, expired, gateway failure, or malformed rate never breaks marketing SSR', async () => {
  try {
    for (const [mode, message] of [['unavailable', 'belum tersedia'], ['expired', 'belum diperbarui'], ['disconnect', 'gagal dimuat'], ['ok', 'gagal dimuat']]) {
      fixture.state.mode = mode
      if (mode === 'ok') fixture.state.estimatedRate = 'invalid'
      for (const { path, title } of pages) {
        const response = await fetch(`${web.origin}${path}`)
        assert.equal(response.status, 200)
        const html = await response.text()
        assert.ok(html.includes(title))
        assert.ok(html.includes(`Kurs estimasi ${message}`))
        assert.match(html, /Hubungi CS untuk konfirmasi kurs/)
        assert.doesNotMatch(html, /Rp 2\.700|Rp 2\.931,15|Rp 2,931\.15|Rp 3\.077\.708/)
      }
    }
  } finally { fixture.state.mode = 'ok'; fixture.state.estimatedRate = '2931.15' }
})