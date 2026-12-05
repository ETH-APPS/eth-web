import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { CmsRmbRateSettings, UpdateRmbRatePayload } from '#shared/types/rmb-rate'

export async function getRmbRateSettings(api: AxiosInstance, signal: AbortSignal) {
  const response = await api.get<ApiEnvelope<CmsRmbRateSettings>>('/cms/rmb-rate', { signal })
  return response.data.data
}

export async function updateRmbRateSettings(api: AxiosInstance, input: UpdateRmbRatePayload) {
  const response = await api.patch<ApiEnvelope<CmsRmbRateSettings>>('/cms/rmb-rate', input)
  return response.data.data
}