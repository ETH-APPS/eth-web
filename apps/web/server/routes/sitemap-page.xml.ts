import { indexablePages } from '../utils/indexableRoutes'
import { escapeSitemapXml, getSitemapSiteUrl } from '../utils/sitemap'

export default defineEventHandler((event) => {
  const siteUrl = getSitemapSiteUrl(event)

  // Keep static-page discovery independent of the article API.
  // Omit lastmod until accurate per-page content modification dates are available.
  const urls = indexablePages.map(page => [
    '  <url>',
    `    <loc>${escapeSitemapXml(new URL(page.path, siteUrl).href)}</loc>`,
    `    <changefreq>${page.changefreq}</changefreq>`,
    `    <priority>${page.priority.toFixed(1)}</priority>`,
    '  </url>',
  ].join('\n')).join('\n')

  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
  ].join('\n')
})
