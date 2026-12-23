import { setHeader } from 'h3'
import type { CmsUser } from '../../../shared/types/auth'
import { updateCmsSessionUser } from '../../utils/auth'
import { forwardCmsMultipart } from '../../utils/cms'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const result = await forwardCmsMultipart<CmsUser>(event, '/cms/profile', 'patch')
  await updateCmsSessionUser(event, result.data)
  return result
})
