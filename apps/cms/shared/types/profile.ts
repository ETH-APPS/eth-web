import type { CmsAuthorProfile } from './auth'

export interface UpdateCmsProfile {
  firstName?: string
  lastName?: string | null
  authorProfile?: Partial<CmsAuthorProfile>
  removeAvatar?: boolean
}

export interface SaveCmsProfile {
  profile: UpdateCmsProfile
  avatar?: File
}
