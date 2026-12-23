import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { CmsUser } from '#shared/types/auth'
import type { SaveCmsProfile } from '#shared/types/profile'

export async function saveCmsProfile(api: AxiosInstance, input: SaveCmsProfile) {
  const body = new FormData()
  if (Object.keys(input.profile).length) body.append('profile', JSON.stringify(input.profile))
  if (input.avatar) body.append('avatar', input.avatar)
  const response = await api.patch<ApiEnvelope<CmsUser>>('/cms/profile', body)
  return response.data.data
}
