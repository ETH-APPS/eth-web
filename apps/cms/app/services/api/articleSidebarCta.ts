import type { AxiosInstance } from 'axios'
import type { ArticleMedia } from '#shared/types/article'
import type { ArticleSidebarCta, SaveArticleSidebarCta } from '#shared/types/article-sidebar-cta'
import { sidebarCtaImageTypes, sidebarCtaLinkError } from '~/utils/article-sidebar-cta'

const path = '/cms/article-sidebar-cta'
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const positiveInteger = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

function isMedia(value: unknown): value is ArticleMedia {
  return isRecord(value) && value.kind === 'BANNER_ILLUSTRATION'
    && typeof value.id === 'string' && value.id.length > 0
    && typeof value.url === 'string' && /^https?:\/\/[^/?#]+/i.test(value.url) && !sidebarCtaLinkError(value.url)
    && typeof value.mimeType === 'string' && sidebarCtaImageTypes.includes(value.mimeType)
    && positiveInteger(value.sizeBytes) && positiveInteger(value.width) && positiveInteger(value.height)
}

function isSettings(value: unknown): value is ArticleSidebarCta {
  if (!isRecord(value) || value.key !== 'ARTICLE_SIDEBAR_CTA'
    || typeof value.version !== 'number' || !Number.isInteger(value.version) || value.version < 0 || value.version > 2_147_483_647
    || typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))
    || !(value.updatedById === null || (typeof value.updatedById === 'string' && value.updatedById.length > 0))
    || typeof value.openInNewTab !== 'boolean'
    || !(value.linkUrl === null ? !value.openInNewTab : typeof value.linkUrl === 'string' && value.linkUrl.trim() === value.linkUrl && value.linkUrl !== '' && !sidebarCtaLinkError(value.linkUrl))) return false

  return value.image === null
    ? value.version === 0 && value.imageAlt === null && value.linkUrl === null && value.updatedById === null
    : value.version > 0 && isMedia(value.image) && typeof value.imageAlt === 'string' && Boolean(value.imageAlt.trim()) && [...value.imageAlt].length <= 300
}

function readSettings(envelope: unknown): ArticleSidebarCta {
  if (!isRecord(envelope) || typeof envelope.request_id !== 'string' || !isSettings(envelope.data))
    throw new Error('Respons pengaturan CTA sidebar tidak valid.')
  return envelope.data
}

export async function getArticleSidebarCta(api: AxiosInstance, signal: AbortSignal) {
  const response = await api.get<unknown>(path, { signal })
  return readSettings(response.data)
}

export async function saveArticleSidebarCta(api: AxiosInstance, input: SaveArticleSidebarCta) {
  const body = new FormData()
  body.append('version', String(input.version))
  body.append('imageAlt', input.imageAlt)
  body.append('linkUrl', input.linkUrl)
  body.append('openInNewTab', String(input.openInNewTab))
  if (input.image) body.append('image', input.image)
  const response = await api.put<unknown>(path, body)
  const saved = readSettings(response.data)
  if (saved.version !== input.version + 1 || saved.imageAlt !== input.imageAlt
    || saved.linkUrl !== (input.linkUrl || null) || saved.openInNewTab !== input.openInNewTab)
    throw new Error('Respons simpan tidak mengonfirmasi pengaturan yang dikirim.')
  return saved
}