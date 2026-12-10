import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { CmsGuide, GuideAuthorOption, GuideContent } from '#shared/types/import-guide'

const path = '/cms/pages/import-china-guide'

export async function getImportGuide(api: AxiosInstance) {
  return (await api.get<ApiEnvelope<CmsGuide>>(path)).data.data
}

export async function saveImportGuide(api: AxiosInstance, version: number, content: GuideContent) {
  return (await api.put<ApiEnvelope<CmsGuide>>(path, { version, content })).data.data
}

export async function getImportGuideAuthors(api: AxiosInstance) {
  return (await api.get<ApiEnvelope<GuideAuthorOption[]>>(`${path}/authors`)).data.data
}