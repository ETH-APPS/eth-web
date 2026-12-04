import axios from 'axios'
import type { ApiEnvelope } from '../../shared/types/api'
import type { PublicRmbRate } from '../../shared/types/rmb-rate'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  try {
    const response = await axios.get<ApiEnvelope<PublicRmbRate>>('/rmb-rate', {
      baseURL: useRuntimeConfig(event).apiBaseUrl,
      timeout: 10_000,
      maxRedirects: 0,
      headers: { Accept: 'application/json' },
    })
    setResponseStatus(event, response.status)
    return response.data
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      throw createError({
        statusCode: error.response.status,
        statusMessage: 'RMB rate request failed',
        data: error.response.data,
      })
    }
    throw createError({ statusCode: 502, statusMessage: 'RMB rate API unavailable' })
  }
})