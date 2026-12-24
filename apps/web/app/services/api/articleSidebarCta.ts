import type { AxiosInstance } from 'axios'
import type { ArticleSidebarCta } from '#shared/types/article-sidebar-cta'
import type { ArticleMedia } from '#shared/types/article'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const positiveInteger = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

function isSafeUrl(value: unknown, allowInternal = false): value is string {
  if (typeof value !== 'string' || /[\\\s\p{Cc}<>"`{}|^]/u.test(value) || /%(?![\da-f]{2})/i.test(value))
    return false
  if (allowInternal && /^\/(?!\/)/.test(value)) return true
  // Do not accept malformed forms that the URL parser silently repairs.
  return /^https?:\/\/[^/?#]+/i.test(value) && Boolean(URL.parse(value)?.hostname)
}

function isMedia(value: unknown): value is ArticleMedia {
  return isRecord(value) && typeof value.id === 'string' && value.id.trim() !== ''
    && value.kind === 'BANNER_ILLUSTRATION' && isSafeUrl(value.url)
    && typeof value.mimeType === 'string' && ['image/jpeg', 'image/png', 'image/webp'].includes(value.mimeType)
    && positiveInteger(value.sizeBytes) && positiveInteger(value.width) && positiveInteger(value.height)
}

function isSettings(value: unknown): value is ArticleSidebarCta {
  return isRecord(value) && value.key === 'ARTICLE_SIDEBAR_CTA' && isMedia(value.image)
    && typeof value.imageAlt === 'string' && value.imageAlt.trim() !== '' && [...value.imageAlt].length <= 300
    && typeof value.openInNewTab === 'boolean'
    && (value.linkUrl === null ? !value.openInNewTab : isSafeUrl(value.linkUrl, true) && [...value.linkUrl].length <= 2048)
    && typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt))
}

export async function getArticleSidebarCta(api: AxiosInstance, signal?: AbortSignal): Promise<ArticleSidebarCta | null> {
  const { data: envelope } = await api.get<unknown>('/article-sidebar-cta', { signal, maxRedirects: 0 })
  if (isRecord(envelope) && typeof envelope.request_id === 'string' && envelope.request_id && (envelope.data === null || isSettings(envelope.data)))
    return envelope.data
  throw new Error('Invalid article sidebar CTA response')
}