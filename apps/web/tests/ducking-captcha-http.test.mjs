import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startFixtureWeb } from './ducking-fixture-web.mjs'

test('keyword BFF forwards and verifies each attempt, without exposing upstream details', async t => {
  const origin = await startFixtureWeb(t)
  const search = (token, keyword = 'sepatu') => fetch(`${origin}/api/products/search?source=1688&keyword=${keyword}`, {
    headers: token === undefined ? {} : { 'X-Recaptcha-Token': token },
  })
  const error = async (response, status, code) => {
    assert.equal(response.status, status)
    const body = await response.json()
    assert.equal(body.data?.code, code)
    assert.doesNotMatch(JSON.stringify(body), /do-not-forward|fixture-(?:rejected|required|unavailable)/)
  }

  await error(await search(), 403, 'CAPTCHA_REQUIRED')
  await error(await search('x'.repeat(4097)), 403, 'CAPTCHA_REJECTED')
  await error(await search('fixture-token-1, fixture-token-2'), 403, 'CAPTCHA_REJECTED')
  const results = await Promise.all([search('fixture-token-1'), search('fixture-token-2')])
  results.push(await search('fixture-token-3'))
  for (const [index, response] of results.entries()) {
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal((await response.json()).products[0].title, `Fixture 1688 ${index + 1}`)
  }
  await error(await search(), 403, 'CAPTCHA_REQUIRED')
  await error(await search('fixture-required'), 403, 'CAPTCHA_REQUIRED')
  await error(await search('fixture-rejected'), 403, 'CAPTCHA_REJECTED')
  await error(await search('fixture-unavailable'), 503, 'CAPTCHA_UNAVAILABLE')
  await error(await search('fixture-token-4', 'cooldown'), 502)
  await error(await search('fixture-token-5'), 429)

  const top = await fetch(`${origin}/api/products/toplist`)
  assert.equal(top.status, 200)
  assert.equal((await top.json()).products[0].title, 'Fixture Top List')
})