export interface CrmUser {
  id: string
  email: string
  firstName: string
  lastName: string | null
  role: string
  permissions: string[]
}

export type CrmSessionUser = CrmUser

export interface AuthTokenData {
  user: CrmUser
  tokenType: 'Bearer'
  accessToken: string
  refreshToken: string
  expiresInSeconds: number
}
