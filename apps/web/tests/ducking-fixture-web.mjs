import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export async function listening(child, stream, pattern) {
  let output = ''
  child[stream].on('data', chunk => { output += chunk })
  child[stream === 'stdout' ? 'stderr' : 'stdout'].resume()
  for (let i = 0; i < 400; i++) {
    if (child.exitCode !== null) break
    const value = output.match(pattern)?.[1]
    if (value) return value
    await delay(25)
  }
  throw new Error(`Fixture did not start: ${output}`)
}

export async function startFixtureWeb(t) {
  const entry = fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))
  const preload = fileURLToPath(new URL('./ducking-gateway-fixture.mjs', import.meta.url))
  const web = spawn(process.execPath, ['--import', preload, entry], { env: {
    PATH: process.env.PATH, NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: '0',
    NUXT_API_BASE_URL: 'http://127.0.0.1:1', NUXT_PUBLIC_SITE_URL: 'https://fixture.test',
    NUXT_DUCKING_SIGNING_SECRET: 'fixture-signing', NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY: 'fixture-site-key',
  }, stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(async () => {
    if (web.exitCode !== null || web.signalCode !== null) return
    const exiting = once(web, 'exit')
    web.kill()
    await exiting
  })
  return listening(web, 'stdout', /Listening on (http:\/\/127\.0\.0\.1:\d+)/)
}