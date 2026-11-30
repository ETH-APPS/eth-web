import axios from 'axios'
import type { H3Event } from 'h3'

export function articleBackend(event: H3Event) {
  return axios.create({
    baseURL: useRuntimeConfig(event).apiBaseUrl,
    timeout: 10_000,
    headers: { Accept: 'application/json' },
  })
}

export function articleUpstreamError(error: unknown): never {
  if (axios.isAxiosError(error) && error.response) {
    throw createError({
      statusCode: error.response.status,
      statusMessage: 'Article request failed',
    })
  }
  throw createError({ statusCode: 502, statusMessage: 'Article API unavailable' })
}
