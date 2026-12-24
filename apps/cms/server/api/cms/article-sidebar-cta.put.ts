import { setHeader } from 'h3'
import type { ArticleSidebarCta } from '../../../shared/types/article-sidebar-cta'
import { forwardCmsMultipart } from '../../utils/cms'

export default defineEventHandler((event) => {
  setHeader(event, 'cache-control', 'no-store')
  return forwardCmsMultipart<ArticleSidebarCta>(event, '/cms/article-sidebar-cta', 'put')
})