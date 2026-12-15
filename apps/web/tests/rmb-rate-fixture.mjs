import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

export const pages = [
  { path: '/', form: '#home-rmb-estimator-form', amount: '#home-rmb-amount', idr: '#home-rmb-idr-amount', heading: 'H3', title: 'Solusi Logistik Import Terpadu', section: '#home-logistics-estimator' },
  { path: '/transfer-rmb', form: '#rmb-calculator', amount: '#rmb-amount', idr: '#rmb-idr-amount', heading: 'H2', title: 'Jasa Transfer RMB', section: '#rmb-calculator' },
  { path: '/calculator-transfer-rmb', form: '#rmb-rate-estimator-form', amount: '#rmb-transfer-amount', idr: '#rmb-transfer-idr-amount', heading: 'H1', title: 'Kalkulator Transfer RMB', section: '#rmb-rate-estimator' },
]

export async function startWeb(backendOrigin, runtime = {}) {
  const web = spawn(process.execPath, [fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))], {
    env: { ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: '0', NUXT_API_BASE_URL: backendOrigin, NUXT_DUCKING_SIGNING_SECRET: '', NUXT_PUBLIC_SITE_URL: '', ...runtime },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  web.stderr.resume()
  const stop = async () => {
    if (!web.pid || web.exitCode !== null || web.signalCode !== null) return
    const exited = once(web, 'exit')
    web.kill()
    await exited
  }
  try {
    const origin = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Build web before running the RMB suite')), 10_000)
      let stdout = ''
      web.once('error', error => { clearTimeout(timer); reject(error) })
      web.once('exit', () => { clearTimeout(timer); reject(new Error('Web server exited before listening')) })
      web.stdout.setEncoding('utf8').on('data', chunk => {
        stdout += chunk
        const match = stdout.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)
        if (match) { clearTimeout(timer); resolve(match[1]) }
      })
    })
    return { origin, stop }
  } catch (error) { await stop(); throw error }
}

export async function startRateFixture() {
  const now = Date.now()
  const state = { estimatedRate: '2931.15', version: 'fixture:1', mode: 'ok', wait: 0, reads: [], sourceFetchedAt: new Date(now - 300_000).toISOString(), validUntil: new Date(now + 259_200_000 - 300_000).toISOString() }
  const backend = createServer(async (req, res) => {
    if (req.url === '/cargo-rates' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ request_id: 'cargo-fixture', data: ['FCL', 'LCL', 'AIR'].map(service => ({
        service, mode: 'MANUAL', fixedPrice: null, options: [], version: 1, updatedAt: state.sourceFetchedAt,
      })) }))
    }
    if (req.url !== '/rmb-rate' || req.method !== 'GET') { res.writeHead(404); return res.end() }
    state.reads.push({ authorization: Boolean(req.headers.authorization), cookie: Boolean(req.headers.cookie), key: Boolean(req.headers['x-api-key'] || req.headers['x-api-co-id']) })
    const { mode, wait, estimatedRate, version, sourceFetchedAt, validUntil } = state
    if (wait) await delay(wait)
    if (mode === 'disconnect') return req.socket.destroy()
    const data = { bankCode: 'bca', currency: 'CNH', quoteCurrency: 'IDR', rateType: 'tt-counter', estimatedRate, adminFeeRmb: '50.00', sourceFetchedAt, validUntil, snapshotVersion: version }
    const error = { code: mode === 'error' ? 'INTERNAL_SERVER_ERROR' : `RMB_RATE_${mode.toUpperCase()}`, message: 'fixture upstream error' }
    res.writeHead(mode === 'ok' ? 200 : mode === 'error' ? 500 : 503, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ request_id: 'rmb-fixture', ...(mode === 'ok' ? { data } : { error }) }))
  })
  backend.listen(0, '127.0.0.1')
  await once(backend, 'listening')
  const backendOrigin = `http://127.0.0.1:${backend.address().port}`
  const stop = () => { backend.closeAllConnections(); return new Promise(resolve => backend.close(resolve)) }
  return { backendOrigin, state, stop }
}