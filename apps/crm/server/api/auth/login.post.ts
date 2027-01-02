import axios from 'axios'
import { createError, readBody, setHeader } from 'h3'
import type { ApiEnvelope } from '../../../shared/types/api'
import type { AuthTokenData } from '../../../shared/types/auth'
import { assertSameOrigin, backendApi, upstreamError } from '../../utils/api'
import { createCrmSession } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  setHeader(event, 'cache-control', 'no-store')
  const body = await readBody<{ email?: unknown, password?: unknown }>(event)
  if (!body || typeof body.email !== 'string' || typeof body.password !== 'string')
    throw createError({ status: 400, statusText: 'Email and password are required' })

  try {
    const response = await backendApi(event).post<ApiEnvelope<AuthTokenData>>('/auth/login', {
      email: body.email,
      password: body.password,
    })
    await createCrmSession(event, response.data.data)
    return { request_id: response.data.request_id, data: response.data.data.user }
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.headers['retry-after']) {
      const retryAfter = Number(error.response.headers['retry-after'])
      if (Number.isSafeInteger(retryAfter) && retryAfter >= 0)
        setHeader(event, 'Retry-After', retryAfter)
    }
    upstreamError(error)
  }
})
