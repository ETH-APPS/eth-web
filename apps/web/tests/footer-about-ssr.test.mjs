import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('homepage footer is initially collapsed with its full content in the server HTML', async (t) => {
  const web = spawn(process.execPath, [fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))], {
    env: { ...process.env, NITRO_HOST: '127.0.0.1', NITRO_PORT: '0', NUXT_PUBLIC_SITE_URL: 'https://footer-fixture.test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  t.after(() => { if (web.exitCode === null) web.kill() })

  let stdout = ''
  let stderr = ''
  web.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  const origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Build web before running the footer SSR test. ${stderr}`)), 5000)
    web.once('error', error => { clearTimeout(timeout); reject(error) })
    web.once('exit', () => { clearTimeout(timeout); reject(new Error(`Web exited: ${stderr}`)) })
    web.stdout.setEncoding('utf8').on('data', (chunk) => {
      stdout += chunk
      const match = stdout.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
  })

  const homepage = await fetch(origin)
  assert.equal(homepage.status, 200)
  const html = await homepage.text()
  await t.test('homepage media coverage links are marked nofollow in the server HTML', () => {
    const mediaLinks = [...html.matchAll(/<a\b[^>]*\baria-label="Baca liputan ETH Cargo di [^"]+"[^>]*>/g)].map(match => match[0])
    assert.ok(mediaLinks.some(link => /href="https:\/\/www\.tribunnews\.com\//.test(link)))
    assert.ok(mediaLinks.some(link => /href="https:\/\/rri\.co\.id\//.test(link)))
    for (const link of mediaLinks) {
      const rel = link.match(/\brel="([^"]+)"/)?.[1].split(/\s+/) ?? []
      for (const token of ['nofollow', 'noopener', 'noreferrer'])
        assert.ok(rel.includes(token), `Missing rel=${token}: ${link}`)
    }
  })
  const panel = html.match(/<details\b([^>]*\bid="footer-about"[^>]*)>([\s\S]*?)<\/details>/)
  assert.ok(panel, 'expected the disclosure in the initial HTML')
  const [, attributes, content] = panel
  assert.doesNotMatch(attributes, /(?:^|\s)open(?:\s|=|$)/)
  assert.match(content, /^<summary\b[^>]*><h2\b[^>]*><span>Tentang ETH Cargo \| Jasa Forwarder China Indonesia #1<\/span>/)
  assert.equal([...content.matchAll(/<p\b/g)].length, 2)
  assert.match(content, /operasional yang terkelola\.<\/p>/)
  assert.match(content, /aman, dan dapat diprediksi\.<\/p>/)
  assert.match(content, /<h3\b[^>]*>Layanan Utama Kami:<\/h3>/)
  assert.deepEqual([...content.matchAll(/<li\b[^>]*>([^:<]+):/g)].map(match => match[1]), [
    'Jasa cargo China', 'Jasa Transfer RMB', 'Jasa Sourcing China',
  ])

  const otherPage = await fetch(`${origin}/about-us`)
  assert.equal(otherPage.status, 200)
  assert.doesNotMatch(await otherPage.text(), /id="footer-about"/)
})