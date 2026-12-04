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
