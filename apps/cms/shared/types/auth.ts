export interface CmsAuthorProfile {
  slug: string
  jobTitle: string
  bio: string
  linkedinUrl: string
}

export interface CmsUser {
  id: string
  email: string
  firstName: string
  lastName: string | null
  avatarUrl: string | null
  role: string
  permissions: string[]
  authorProfile: CmsAuthorProfile | null
}

export type CmsSessionUser = Omit<CmsUser, 'authorProfile' | 'avatarUrl'>

export interface AuthTokenData {
  user: CmsUser
  tokenType: 'Bearer'
  accessToken: string
  refreshToken: string
  expiresInSeconds: number
}
