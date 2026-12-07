import { indexablePages } from '../utils/indexableRoutes'
import { renderStaticSitemap } from '../utils/sitemap'

export default defineEventHandler(event => renderStaticSitemap(event, indexablePages))
