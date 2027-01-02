import type { CrmSessionUser } from './auth'

declare module '#auth-utils' {
  interface User extends CrmSessionUser {}

  interface UserSession {
    loggedInAt: string
  }

  interface SecureSessionData {
    accessToken: string
    refreshToken: string
    accessExpiresAt: number
    refreshExpiresAt: number
  }
}

export {}
