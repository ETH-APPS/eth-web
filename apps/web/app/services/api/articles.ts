import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type { ArticleFaq, ArticleHomepage, ArticleList, ArticleMedia, PublishedArticle } from '#shared/types/article'

type ArticleDetailPayload = Omit<PublishedArticle, 'faq' | 'banner'> & {
  faq?: unknown
  banner: Omit<PublishedArticle['banner'], 'mobileImage' | 'mobileImageAlt' | 'linkUrl'> & {
    mobileImage?: unknown
    mobileImageAlt?: unknown
    linkUrl?: unknown
  }
}

export async function getArticleHomepage(api: AxiosInstance, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<ArticleHomepage>>('/article-homepage', { signal })
  return response.data.data
}

export async function getArticle(api: AxiosInstance, slug: string, signal?: AbortSignal): Promise<PublishedArticle> {
  const response = await api.get<ApiEnvelope<ArticleDetailPayload>>(`/articles/${encodeURIComponent(slug)}`, { signal })
  const article = response.data.data
  const { mobileImage, mobileImageAlt } = article.banner
  const image = isMobileImage(mobileImage) ? mobileImage : null
  return {
    ...article,
    faq: isArticleFaq(article.faq) ? article.faq : null,
    banner: {
      ...article.banner,
      mobileImage: image,
      mobileImageAlt: image && isText(mobileImageAlt) ? mobileImageAlt : null,
      linkUrl: normalizeBannerLink(article.banner.linkUrl),
    },
  }
}

const isRecord = (entry: unknown): entry is Record<string, unknown> =>
  typeof entry === 'object' && entry !== null && !Array.isArray(entry)
const isText = (entry: unknown): entry is string => typeof entry === 'string' && entry.trim() !== ''
const isPositiveInteger = (entry: unknown): entry is number =>
  typeof entry === 'number' && Number.isSafeInteger(entry) && entry > 0

function normalizeBannerLink(value: unknown): string | null {
  // Do not allow trimming to turn a URL with control characters into a valid link.
  if (typeof value !== 'string' || /\p{Cc}/u.test(value)) return null
  const url = value.trim()
  if (!url || Array.from(url).length > 2048 || /[\\\s<>"`{}|^]/u.test(url) || /%(?![0-9a-f]{2})/i.test(url)) return null
  if (/^\/(?!\/)/.test(url)) return url
  // Reject repaired forms such as https:///host; keep the original href spelling.
  return /^https?:\/\/[^/?#]+/i.test(url) && URL.parse(url)?.hostname ? url : null
}

function isMobileImage(value: unknown): value is ArticleMedia {
  if (!isRecord(value) || !isText(value.url) || !isText(value.id) || !isText(value.kind)
    || typeof value.mimeType !== 'string' || !value.mimeType.startsWith('image/')
    || !isPositiveInteger(value.sizeBytes) || !isPositiveInteger(value.width) || !isPositiveInteger(value.height))
    return false

  // API media is HTTP(S); also allow same-origin paths without resolving against the browser.
  const url = value.url.trim()
  return !url.includes('\\') && (/^\/(?!\/)/.test(url)
    || (/^https?:\/\//i.test(url) && URL.canParse(url)))
}

// Allow older API responses without FAQ; shape checking is not HTML sanitization.
function isArticleFaq(value: unknown): value is ArticleFaq {
  return isRecord(value) && isText(value.subtitle)
    && (value.description === undefined || typeof value.description === 'string')
    && Array.isArray(value.items) && value.items.length > 0
    && value.items.every((item: unknown) => isRecord(item) && isText(item.question) && isText(item.answerHtml))
}

export async function listArticles(api: AxiosInstance, page: number, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<ArticleList>>('/articles', {
    params: { page, limit: 100 },
    signal,
  })
  return response.data.data
}

// Keep the existing multi-tag filters and sorting correct across the entire
// catalogue, not just the first API page. The backend currently sorts by date only.
export async function getArticleCatalog(api: AxiosInstance, signal?: AbortSignal) {
  const first = await listArticles(api, 1, signal)
  const items = [...first.items]
  for (let page = 2; page <= first.pagination.totalPages; page++) {
    const next = await listArticles(api, page, signal)
    items.push(...next.items)
  }
  return [...new Map(items.map(article => [article.id, article])).values()]
}
