import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

export const fixtureEmail = 'rmb-staff@example.test'
export const fixturePassword = 'rmb-fixture-password'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `http://localhost:${server.address().port}`
}

function close(server) {
  server.closeAllConnections()
  return new Promise(resolve => server.close(resolve))
}

export async function startRmbRateFixture({ handleCmsRequest, handlePublicRequest } = {}) {
  const sourceTime = '2026-12-04T02:00:00.000Z'
  const user = {
    id: 'rmb-staff', email: fixtureEmail, firstName: 'Staf', lastName: 'Fixture',
    role: 'STAFF', permissions: ['CMS_ACCESS'], authorProfile: null,
  }
  const quote = { bankCode: 'bca', currency: 'CNH', quoteCurrency: 'IDR', rateType: 'tt-counter', sourceFetchedAt: sourceTime, validUntil: '2026-12-07T02:00:00.000Z' }
  const state = {
    margin: 90, version: 1, updatedAt: sourceTime, sourceStatus: 'AVAILABLE',
    allowCms: true, expiredSession: false, failure: null, getFailure: null,
    loginExpiry: 900, getDelay: 0, patchDelay: 0, patches: [], paths: [], secrets: new Set(),
  }
  const createTokens = () => {
    const accessToken = randomBytes(32).toString('base64url')
    const refreshToken = randomBytes(32).toString('base64url')
    state.secrets.add(accessToken).add(refreshToken)
    return { accessToken, refreshToken, user, expiresInSeconds: state.loginExpiry }
  }
  const effectiveRate = () => `${2841 + state.margin}.15`
  const settings = () => ({
    marginRupiah: state.margin, marginVersion: state.version, marginUpdatedAt: state.updatedAt,
    marginUpdatedById: state.version === 1 ? null : user.id, sourceStatus: state.sourceStatus,
    source: state.sourceStatus === 'UNAVAILABLE' ? null : { ...quote, sellRate: '2841.15', receivedAt: sourceTime },
    effectiveRate: state.sourceStatus === 'UNAVAILABLE' ? null : effectiveRate(),
    schedule: { timezone: 'Asia/Jakarta', weekdays: [1, 2, 3, 4, 5], times: ['09:00', '11:00', '14:00'] },
  })
  const backend = createServer(async (req, res) => {
    const methodPath = `${req.method} ${req.url}`
    state.paths.push(methodPath)
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = req.headers['content-type']?.startsWith('multipart/form-data;') ? raw : raw ? JSON.parse(raw) : {}
    const send = (status, envelope) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ request_id: 'fixture-request', ...envelope }))
    }
    const fail = (status, code, fields) => send(status, { error: { code, message: code, ...(fields ? { fields } : {}) } })
    if (methodPath === 'POST /auth/login') return send(200, { data: createTokens() })
    if (methodPath === 'POST /auth/logout') { res.writeHead(204); return res.end() }
    if (methodPath === 'POST /auth/refresh') return state.expiredSession ? fail(401, 'UNAUTHORIZED') : send(200, { data: createTokens() })
    if (methodPath === 'GET /rmb-rate') {
      if (state.sourceStatus !== 'AVAILABLE') return fail(503, `RMB_RATE_${state.sourceStatus}`)
      return send(200, { data: { ...quote, estimatedRate: effectiveRate(), adminFeeRmb: '50.00', snapshotVersion: `fixture:${state.version}` } })
    }
    if (handlePublicRequest?.({ req, send, user })) return
    if (state.expiredSession || !state.secrets.has(req.headers.authorization?.replace(/^Bearer /, '')))
      return fail(401, 'UNAUTHORIZED')
    if (methodPath === 'GET /auth/me') return send(200, { data: { ...user, permissions: state.allowCms ? user.permissions : [] } })
    if (!state.allowCms) return fail(403, 'FORBIDDEN')
    if (handleCmsRequest?.({ req, body, send, fail, user })) return
    if (methodPath === 'GET /cms/rmb-rate') {
      if (state.getDelay) await delay(state.getDelay)
      return state.getFailure ? fail(state.getFailure, 'UPSTREAM_FAILURE') : send(200, { data: settings() })
    }
    if (methodPath === 'PATCH /cms/rmb-rate') {
      state.patches.push(body)
      if (state.patchDelay) await delay(state.patchDelay)
      if (state.failure === 'disconnect') return req.socket.destroy()
      if (state.failure === 503) return fail(503, 'UPSTREAM_FAILURE')
      if (state.failure === 400 || !Number.isInteger(body.marginRupiah) || body.marginRupiah < 0)
        return fail(400, 'VALIDATION_ERROR', { marginRupiah: ['INVALID_VALUE'] })
      const extra = Object.keys(body).find(key => !['marginRupiah', 'expectedVersion'].includes(key))
      if (extra) return fail(400, 'VALIDATION_ERROR', { [extra]: ['UNEXPECTED_FIELD'] })
      if (body.expectedVersion !== state.version) return fail(409, 'RMB_MARGIN_VERSION_CONFLICT')
      state.margin = body.marginRupiah
      state.version++
      state.updatedAt = '2026-12-04T02:05:00.000Z'
      return send(200, { data: settings() })
    }
    return fail(404, 'NOT_FOUND')
  })

  const backendOrigin = await listen(backend)
  const reservation = createServer()
  const origin = await listen(reservation)
  await close(reservation)
  const cms = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: new URL(origin).port,
      NUXT_API_BASE_URL: backendOrigin, NUXT_CMS_ORIGIN: origin, NUXT_APP_SECRET: randomBytes(32).toString('base64url'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let logs = ''
  for (const stream of [cms.stdout, cms.stderr]) stream.on('data', chunk => { logs += chunk })
  async function stop() {
    if (cms.exitCode === null && cms.signalCode === null) {
      const exit = once(cms, 'exit')
      cms.kill()
      await exit
    }
    await close(backend)
  }
  for (let attempt = 0; attempt < 100 && cms.exitCode === null; attempt++) {
    try {
      if ((await fetch(`${origin}/api/health`)).ok)
        return { origin, backendOrigin, state, stop, logs: () => logs }
    } catch { /* CMS is still starting. */ }
    await delay(50)
  }
  await stop()
  throw new Error('Fixture CMS did not start; build apps/cms first')
}