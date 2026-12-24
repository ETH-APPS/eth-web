import { getRouterParam, setHeader } from 'h3'
import type { ArticleBanner } from '../../../../shared/types/article'
import { bannerMultipartLimit, forwardCmsMultipart } from '../../../utils/cms'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  const id = getRouterParam(event, 'id') ?? ''
  return forwardCmsMultipart<ArticleBanner>(event, `/cms/banners/${encodeURIComponent(id)}`, 'put', bannerMultipartLimit)
})
