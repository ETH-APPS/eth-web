import axios from 'axios'
import type { H3Event } from 'h3'
import type { ApiEnvelope } from '../../shared/types/api'
import { readGlossaryEntries } from '../../shared/utils/glossary'

export async function getPublicGlossary(event: H3Event) {
  setHeader(event, 'cache-control', 'no-store')
  const config = useRuntimeConfig(event)
  if (config.public.glossaryEnabled !== true) {
    setResponseStatus(event, 404)
    return null
  }

  try {
    const { data } = await axios.get<ApiEnvelope<unknown>>('/glossary', {
      baseURL: config.apiBaseUrl,
      timeout: 10_000,
      maxRedirects: 0,
      headers: { Accept: 'application/json' },
    })
    return { request_id: data.request_id, data: readGlossaryEntries(data.data) }
  }
  catch (error) {
    // An upstream 404 is an API error, not evidence that a letter is empty.
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    setResponseStatus(event, status && status >= 400 ? status : 502)
    return null
  }
}