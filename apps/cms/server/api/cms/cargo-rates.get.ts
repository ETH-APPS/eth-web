import { setHeader } from 'h3'
import type { ApiEnvelope } from '../../../shared/types/api'
import type { CargoRateConfig } from '../../../shared/types/cargo-rates'
import { backendApi, upstreamError } from '../../utils/api'
import { cmsAccessToken } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const token = await cmsAccessToken(event)
  try {
    const response = await backendApi(event).get<ApiEnvelope<CargoRateConfig[]>>('/cms/cargo-rates', {
      headers: { Authorization: `Bearer ${token}` },
      maxRedirects: 0,
    })
    return response.data
  } catch (error) {
    upstreamError(error)
  }
})
