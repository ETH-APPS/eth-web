import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

export const password = 'crm-fixture-only-password'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `http://127.0.0.1:${server.address().port}`
}

export async function startCrmFixture() {
  const control = { permissions: null, lifetime: 900, refreshFailure: null, refreshCalls: 0, logoutCalls: 0 }
  const refresh = new Map()
  const access = new Map()
  function identity(kind) {
    return {
      id: `fixture-${kind}`, email: `${kind}@example.test`, firstName: 'Petugas', lastName: null,
      role: kind === 'customer' ? 'CUSTOMER' : kind === 'admin' ? 'ADMIN' : 'STAFF',
      permissions: control.permissions ?? (kind === 'crm' || kind === 'admin' ? ['CRM_ACCESS'] : kind === 'cms' ? ['CMS_ACCESS'] : []),
    }
  }
  function issue(kind) {
    const accessToken = randomBytes(24).toString('hex')
    const refreshToken = randomBytes(24).toString('hex')
    access.set(accessToken, kind)
    refresh.set(refreshToken, kind)
    return { user: identity(kind), tokenType: 'Bearer', accessToken, refreshToken, expiresInSeconds: control.lifetime }
  }
  const backend = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : {}
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(status < 400 ? { data } : { error: { code: status === 429 ? 'AUTH_RATE_LIMITED' : 'UNAUTHORIZED' } }))
    }
    if (req.url === '/auth/login') {
      if (body.email === 'limited@example.test') { res.setHeader('Retry-After', '30'); return send(429, {}) }
      if (body.password !== password) return send(401, {})
      return send(200, issue(body.email.split('@')[0]))
    }
    if (req.url === '/auth/logout') {
      control.logoutCalls++
      refresh.delete(body.refreshToken)
      return res.writeHead(204).end()
    }
    if (req.url === '/auth/refresh') {
      control.refreshCalls++
      if (control.refreshFailure) return send(control.refreshFailure, {})
      const kind = refresh.get(body.refreshToken)
      if (!kind) return send(401, {})
      refresh.delete(body.refreshToken)
      control.lifetime = 900
      return send(200, issue(kind))
    }
    if (req.url === '/auth/me') {
      const kind = access.get(req.headers.authorization?.slice(7))
      return kind ? send(200, identity(kind)) : send(401, {})
    }
    return send(404, {})
  })
  const backendOrigin = await listen(backend)
  const reservation = createServer()
  const origin = await listen(reservation)
  await new Promise(resolve => reservation.close(resolve))
  const app = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: new URL(origin).port,
      NUXT_API_BASE_URL: backendOrigin, NUXT_CRM_ORIGIN: origin,
      NUXT_APP_SECRET: randomBytes(32).toString('base64url'),
    }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  app.stdout.on('data', data => { output = (output + data).slice(-10000) })
  app.stderr.on('data', data => { output = (output + data).slice(-10000) })
  const stop = async () => {
    if (app.exitCode === null && app.signalCode === null) {
      const exited = once(app, 'exit')
      app.kill('SIGTERM')
      await exited
    }
    backend.closeAllConnections()
    await new Promise(resolve => backend.close(resolve))
  }
  try {
    let ready = false
    for (let i = 0; i < 150; i++) {
      if (app.exitCode !== null) throw new Error('CRM fixture exited: ' + output)
      if (await fetch(origin + '/api/health').then(r => r.ok).catch(() => false)) { ready = true; break }
      await delay(100)
    }
    if (!ready) throw new Error('CRM fixture startup timed out: ' + output)
    return { origin, control, refresh, access, stop }
  } catch (error) { await stop(); throw error }
}
