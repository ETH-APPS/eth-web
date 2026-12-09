import { glossaryPath } from '../../shared/utils/glossary'
import { indexablePages } from '../utils/indexableRoutes'
import { renderStaticSitemap } from '../utils/sitemap'

export default defineEventHandler(event => {
  const pages = useRuntimeConfig(event).public.glossaryEnabled === true
    ? [...indexablePages, { path: glossaryPath, changefreq: 'monthly', priority: 0.6 }]
    : indexablePages

  return renderStaticSitemap(event, pages)
})
