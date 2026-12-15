import axios from 'axios'
import type { ApiEnvelope } from '../../shared/types/api'
import type { CargoRateConfig } from '../../shared/types/cargo-rates'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  try {
    const response = await axios.get<ApiEnvelope<CargoRateConfig[]>>('/cargo-rates', {
      baseURL: useRuntimeConfig(event).apiBaseUrl,
      timeout: 10_000,
      maxRedirects: 0,
      headers: { Accept: 'application/json' },
    })
    return response.data
  } catch {
    throw createError({ statusCode: 502, statusMessage: 'Cargo rate settings unavailable' })
  }
})
