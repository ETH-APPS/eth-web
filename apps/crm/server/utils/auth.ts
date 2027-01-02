import axios from 'axios'
import { createError, type H3Event } from 'h3'
import type { ApiEnvelope } from '../../shared/types/api'
import type { AuthTokenData, CrmSessionUser, CrmUser } from '../../shared/types/auth'
import { backendApi, upstreamError } from './api'

const CRM_ACCESS = 'CRM_ACCESS'
const REFRESH_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000
const ACCESS_REFRESH_SKEW_MS = 60_000
const REFRESH_RESULT_GRACE_MS = 15_000
const refreshes = new Map<string, Promise<{ tokens: AuthTokenData, issuedAt: number }>>()

function sessionUser(user: CrmUser): CrmSessionUser {
  // Keep long bios and avatar URLs out of the sealed cookie (4 KiB limit).
  return {
    id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName,
    role: user.role, permissions: user.permissions,
  }
}

async function updateCrmSessionUser(event: H3Event, user: CrmUser) {
  const session = await requireUserSession(event)
  await replaceUserSession(event, { ...session, user: sessionUser(user) })
}

function hasCrmAccess(user: CrmUser) {
  return Array.isArray(user.permissions) && user.permissions.includes(CRM_ACCESS)
}

async function saveSession(event: H3Event, tokens: AuthTokenData, loggedInAt?: string, issuedAt = Date.now()) {
  await replaceUserSession(event, {
    user: sessionUser(tokens.user),
    loggedInAt: loggedInAt ?? new Date().toISOString(),
    secure: {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAt: issuedAt + tokens.expiresInSeconds * 1000,
      refreshExpiresAt: issuedAt + REFRESH_LIFETIME_MS,
    },
  })
}

async function revoke(event: H3Event, refreshToken: string) {
  try {
    await backendApi(event).post('/auth/logout', { refreshToken })
  } catch {
    console.warn('[crm-auth] Refresh token revocation failed')
  }
}

export async function createCrmSession(event: H3Event, tokens: AuthTokenData) {
  if (!hasCrmAccess(tokens.user)) {
    await revoke(event, tokens.refreshToken)
    await clearUserSession(event)
    throw createError({ status: 403, statusText: 'CRM access required' })
  }
  await saveSession(event, tokens)
}

async function rotateTokens(event: H3Event) {
  const session = await requireUserSession(event)
  const secure = session.secure
  if (!secure?.refreshToken || !secure.refreshExpiresAt || secure.refreshExpiresAt <= Date.now()) {
    await clearUserSession(event)
    throw createError({ status: 401, statusText: 'Session expired' })
  }

  let pending = refreshes.get(secure.refreshToken)
  if (!pending) {
    pending = backendApi(event)
      .post<ApiEnvelope<AuthTokenData>>('/auth/refresh', { refreshToken: secure.refreshToken })
      .then(response => ({ tokens: response.data.data, issuedAt: Date.now() }))
    refreshes.set(secure.refreshToken, pending)
    pending.then(() => {
      // Other tabs/in-flight requests may still carry the cookie from before
      // rotation. Reuse the result briefly; the API token remains single-use.
      setTimeout(() => refreshes.delete(secure.refreshToken), REFRESH_RESULT_GRACE_MS).unref()
    }, () => refreshes.delete(secure.refreshToken))
  }

  try {
    const { tokens, issuedAt } = await pending
    if (!hasCrmAccess(tokens.user)) {
      await revoke(event, tokens.refreshToken)
      await clearUserSession(event)
      throw createError({ status: 403, statusText: 'CRM access required' })
    }
    await saveSession(event, tokens, session.loggedInAt, issuedAt)
    return tokens.accessToken
  } catch (error) {
    // API restarts, timeouts and 5xx responses do not establish that the
    // refresh token is invalid. Preserve the cookie so the edit can be retried.
    if (axios.isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0))
      await clearUserSession(event)
    upstreamError(error)
  }
}

export async function crmAccessToken(event: H3Event, forceRefresh = false) {
  const session = await requireUserSession(event)
  if (
    forceRefresh
    || !session.secure?.accessToken
    || !session.secure.accessExpiresAt
    || session.secure.accessExpiresAt <= Date.now() + ACCESS_REFRESH_SKEW_MS
  ) {
    return rotateTokens(event)
  }
  return session.secure.accessToken
}

export async function currentCrmUser(event: H3Event) {
  let token = await crmAccessToken(event)
  let response
  try {
    response = await backendApi(event).get<ApiEnvelope<CrmUser>>('/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 401)
      upstreamError(error)
    token = await crmAccessToken(event, true)
    try {
      response = await backendApi(event).get<ApiEnvelope<CrmUser>>('/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      })
    } catch (retryError) {
      upstreamError(retryError)
    }
  }

  const user = response.data.data
  if (!hasCrmAccess(user)) {
    const session = await getUserSession(event)
    if (session.secure?.refreshToken)
      await revoke(event, session.secure.refreshToken)
    await clearUserSession(event)
    throw createError({ status: 403, statusText: 'CRM access required' })
  }
  const session = await getUserSession(event)
  if (JSON.stringify(session.user) !== JSON.stringify(sessionUser(user)))
    await updateCrmSessionUser(event, user)
  return user
}

export async function revokeCrmSession(event: H3Event) {
  const session = await getUserSession(event)
  if (session.secure?.refreshToken)
    await revoke(event, session.secure.refreshToken)
  await clearUserSession(event)
}
