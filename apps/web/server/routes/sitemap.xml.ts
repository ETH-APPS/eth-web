import { getArticleSitemapPage } from '../utils/articleSitemap'
import { escapeSitemapXml, getSitemapSiteUrl } from '../utils/sitemap'

export default defineEventHandler(async (event) => {
  const siteUrl = getSitemapSiteUrl(event)
  // Only fetch the first public page to discover how many article sitemaps exist.
  const { pagination } = await getArticleSitemapPage(event, 1)
  const paths = [
    '/sitemap-page.xml',
    '/sitemap-legalities.xml',
    ...(useRuntimeConfig(event).public.glossaryEnabled === true ? ['/sitemap-glossary.xml'] : []),
    ...Array.from({ length: pagination.totalPages }, (_, index) => `/sitemap-artikel.xml?page=${index + 1}`),
  ]
  const sitemaps = paths.map(path => [
    '  <sitemap>',
    `    <loc>${escapeSitemapXml(new URL(path, siteUrl).href)}</loc>`,
    '  </sitemap>',
  ].join('\n')).join('\n')

  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    sitemaps,
    '</sitemapindex>',
  ].join('\n')
})
