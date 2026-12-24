import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

export const fixtureEmail = 'profile-writer@example.test'
export const fixturePassword = 'profile-fixture-password'
export const avatarPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9n8AAAAASUVORK5CYII=', 'base64')

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `http://localhost:${server.address().port}`
}
async function close(server) {
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
export async function startProfileFixture({ handleCmsRequest } = {}) {
  const initial = {
    id: '329416ef-36cd-4c5a-a15b-82a9b5ca5a96', email: fixtureEmail,
    firstName: 'Widya', lastName: 'Nuraini', avatarUrl: null,
    role: 'STAFF', permissions: ['CMS_ACCESS'],
    authorProfile: { slug: 'widya-nuraini', jobTitle: 'Content Writer', bio: 'Panduan impor dan pengiriman.', linkedinUrl: '' },
  }
  const state = {
    user: structuredClone(initial), paths: [], writes: [], secrets: new Set(),
    access: new Set(), refresh: new Set(), refreshCalls: 0, loginExpiry: 900,
    allowCms: true, expired: false, failure: null, fieldErrors: { 'profile.authorProfile.bio': ['MAX_LENGTH'] },
    getFailure: null, slugConflict: false, delay: 0, refreshFailure: null, refreshDelay: 0, commitThenDisconnect: false,
  }
  let origin
  const tokens = () => {
    const accessToken = randomBytes(32).toString('base64url')
    const refreshToken = randomBytes(32).toString('base64url')
    state.access.add(accessToken)
    state.refresh.add(refreshToken)
    state.secrets.add(accessToken).add(refreshToken)
    return { user: state.user, accessToken, refreshToken, expiresInSeconds: state.loginExpiry, tokenType: 'Bearer' }
  }
  const backend = createServer(async (req, res) => {
    try {
      const route = `${req.method} ${req.url}`
      state.paths.push(route)
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const raw = Buffer.concat(chunks)
      const send = (status, data) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ request_id: 'profile-request', data }))
      }
      const fail = (status, code, fields) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ request_id: 'profile-request', error: { code, message: code, ...(fields ? { fields } : {}) } }))
      }
      if (route === 'POST /auth/login') return send(200, tokens())
      if (route === 'POST /auth/logout') { res.writeHead(204); return res.end() }
      if (route === 'POST /auth/refresh') {
        state.refreshCalls++
        if (state.refreshDelay) await delay(state.refreshDelay)
        if (state.refreshFailure) return fail(state.refreshFailure, 'UNAUTHORIZED')
        if (!state.refresh.delete(JSON.parse(raw).refreshToken)) return fail(401, 'UNAUTHORIZED')
        return send(200, tokens())
      }
      if (!state.access.has(req.headers.authorization?.replace(/^Bearer /, '')) || state.expired)
        return fail(401, 'UNAUTHORIZED')
      if (route === 'GET /auth/me') {
        if (state.getFailure) return fail(state.getFailure, 'UPSTREAM_FAILURE')
        return send(200, { ...state.user, permissions: state.allowCms ? ['CMS_ACCESS'] : [] })
      }
      if (!state.allowCms) return fail(403, 'FORBIDDEN')
      if (handleCmsRequest && await handleCmsRequest({ req, res, route, raw, send, fail })) return
      if (route === 'PATCH /cms/profile') {
        const contentType = req.headers['content-type']
        const parts = await new Response(raw, { headers: { 'content-type': contentType } }).formData()
        const profile = parts.get('profile') ? JSON.parse(parts.get('profile')) : {}
        const avatar = parts.get('avatar')
        state.writes.push({
          profile, fields: [...parts.keys()], raw, contentType, bearer: req.headers.authorization,
          avatar: avatar ? { name: avatar.name, type: avatar.type, bytes: Buffer.from(await avatar.arrayBuffer()) } : undefined,
        })
        if (state.delay) await delay(state.delay)
        if (state.failure === 'disconnect') return req.socket.destroy()
        if (state.failure === 400) return fail(400, 'VALIDATION_ERROR', state.fieldErrors)
        if (state.failure) return fail(state.failure, state.failure === 503 ? 'AVATAR_STORAGE_UNAVAILABLE' : state.failure === 409 ? 'AUTHOR_PROFILE_REQUIRED' : state.failure === 413 ? 'HTTP_ERROR' : 'UPSTREAM_FAILURE')
        if (profile.authorProfile?.slug && state.slugConflict) return fail(409, 'AUTHOR_SLUG_CONFLICT', { 'profile.authorProfile.slug': ['ALREADY_USED'] })
        if (profile.removeAvatar && avatar) return fail(400, 'VALIDATION_ERROR', { avatar: ['CONFLICTS_WITH_REMOVE_AVATAR'] })
        if (avatar?.size > 5 * 1024 * 1024) return fail(413, 'HTTP_ERROR')
        if (profile.authorProfile && !state.user.authorProfile) return fail(409, 'AUTHOR_PROFILE_REQUIRED')
        for (const field of ['firstName', 'lastName'])
          if (Object.hasOwn(profile, field)) state.user[field] = profile[field]
        if (profile.authorProfile) Object.assign(state.user.authorProfile, profile.authorProfile)
        if (avatar) state.user.avatarUrl = `${origin}/logo.png?avatar=${state.writes.length}`
        if (profile.removeAvatar) state.user.avatarUrl = null
        if (state.commitThenDisconnect) return req.socket.destroy()
        return send(200, state.user)
      }
      return fail(404, 'NOT_FOUND')
    } catch {
      res.writeHead(400).end()
    }
  })
  const backendOrigin = await listen(backend)
  const reservation = createServer()
  origin = await listen(reservation)
  await close(reservation)
  const cms = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: new URL(origin).port,
      NUXT_API_BASE_URL: backendOrigin, NUXT_CMS_ORIGIN: origin, NUXT_APP_SECRET: randomBytes(32).toString('base64url'),
    }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  let logs = ''
  for (const stream of [cms.stdout, cms.stderr]) stream.on('data', chunk => { logs += chunk })
  const stop = async () => {
    if (cms.exitCode === null && cms.signalCode === null) { const exited = once(cms, 'exit'); cms.kill(); await exited }
    await close(backend)
  }
  for (let attempt = 0; attempt < 100 && cms.exitCode === null; attempt++) {
    try {
      if ((await fetch(`${origin}/api/health`)).ok)
        return { origin, backendOrigin, state, initial, stop, logs: () => logs }
    } catch { /* Wait for the built CMS process. */ }
    await delay(50)
  }
  await stop()
  throw new Error('CMS fixture did not start; build CMS first')
}
