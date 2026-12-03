import { getArticleSitemapPage } from '../utils/articleSitemap'
import { escapeSitemapXml, getSitemapSiteUrl } from '../utils/sitemap'

export default defineEventHandler(async (event) => {
  const siteUrl = getSitemapSiteUrl(event)
  const pageQuery = getQuery(event).page ?? '1'
  const page = Number(pageQuery)

  // Match the API page bounds; reject arrays, fractions and malformed query values.
  if (typeof pageQuery !== 'string' || !/^[1-9]\d*$/.test(pageQuery) || !Number.isSafeInteger(page) || page > 1_000_000) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sitemap page' })
  }

  // The public API excludes drafts and articles scheduled for future publication.
  const { items, pagination } = await getArticleSitemapPage(event, page)
  if (page > pagination.totalPages || items.length === 0) {
    throw createError({ statusCode: 404, statusMessage: 'Article sitemap not found' })
  }

  const urls = items.map(article => [
    '  <url>',
    `    <loc>${escapeSitemapXml(new URL(`/artikel/${encodeURIComponent(article.slug)}`, siteUrl).href)}</loc>`,
    `    <lastmod>${escapeSitemapXml(article.updatedAt)}</lastmod>`,
    '    <changefreq>monthly</changefreq>',
    '    <priority>0.6</priority>',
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
