import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import { readGlossaryEntries } from '#shared/utils/glossary'

export async function getGlossary(api: AxiosInstance, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<unknown>>('/glossary', { signal })
  return readGlossaryEntries(response.data.data)
}