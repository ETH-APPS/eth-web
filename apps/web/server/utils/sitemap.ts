import type { H3Event } from 'h3'

export function getSitemapSiteUrl(event: H3Event) {
  const configuredSiteUrl = useRuntimeConfig(event).public.siteUrl
  const siteUrl = configuredSiteUrl || (import.meta.dev ? getRequestURL(event).origin : '')

  // Never publish request-host URLs in production when the canonical origin is missing.
  if (!siteUrl) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Sitemap requires NUXT_PUBLIC_SITE_URL',
    })
  }

  return siteUrl
}

export function escapeSitemapXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function renderStaticSitemap(event: H3Event, pages: readonly { path: string, changefreq: string, priority: number }[]) {
  const siteUrl = getSitemapSiteUrl(event)
  // Omit lastmod until accurate per-page content modification dates are available.
  const urls = pages.map(page => [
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
}
