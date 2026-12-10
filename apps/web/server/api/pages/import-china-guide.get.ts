import axios from 'axios'
import type { ApiEnvelope } from '../../../shared/types/api'
import type { PublishedImportGuide } from '../../../shared/types/import-guide'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  try {
    const { data } = await axios.get<ApiEnvelope<PublishedImportGuide>>('/pages/import-china-guide', {
      baseURL: useRuntimeConfig(event).apiBaseUrl,
      timeout: 10_000,
      maxRedirects: 0,
      headers: { Accept: 'application/json' },
    })
    if (data?.data?.key !== 'IMPORT_CHINA_GUIDE' || typeof data.data.bodyHtml !== 'string')
      throw new Error('Invalid import guide response')
    return data
  } catch (error) {
    const missing = axios.isAxiosError(error) && error.response?.status === 404
    throw createError({ statusCode: missing ? 404 : 502, statusMessage: missing ? 'Import guide not published' : 'Import guide API unavailable' })
  }
})