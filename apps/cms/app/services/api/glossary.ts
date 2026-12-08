import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { GlossaryEntry, GlossaryList, GlossaryListParams, SaveGlossaryEntry } from '#shared/types/glossary'

export async function listGlossary(api: AxiosInstance, params: GlossaryListParams, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<GlossaryList>>('/cms/glossary', { params, signal })
  return response.data.data
}

export async function saveGlossaryEntry(api: AxiosInstance, input: SaveGlossaryEntry, id?: string) {
  const response = id
    ? await api.put<ApiEnvelope<GlossaryEntry>>(`/cms/glossary/${encodeURIComponent(id)}`, input)
    : await api.post<ApiEnvelope<GlossaryEntry>>('/cms/glossary', input)
  return response.data.data
}

export async function deleteGlossaryEntry(api: AxiosInstance, id: string) {
  await api.delete(`/cms/glossary/${encodeURIComponent(id)}`)
}