import type { AxiosInstance } from 'axios'
import type { ApiEnvelope } from '#shared/types/api'
import type {
  ArticleBanner,
  ArticleCard,
  ArticleList,
  ArticleMedia,
  ArticleAssetKind,
  CmsMediaKind,
  CmsMediaItem,
  CmsMediaList,
  MediaGalleryStatus,
  UpdateArticleMedia,
  ArticleTaxonomy,
  UpdateArticlePayload,
  CmsArticleDetail,
  PublishArticleDraftPayload,
  PublishNewArticlePayload,
  CreatedArticle,
  PublishedArticle,
  ArticleDraft,
  SaveArticleDraftPayload,
} from '#shared/types/article'

export type TaxonomyResource = 'categories' | 'tags'
export type { ArticleAssetKind } from '#shared/types/article'
export interface ArticleListParams {
  page: number
  limit: number
  q?: string
  category?: string
}

interface BannerContent {
  title: string
  description: string
  linkUrl?: string
}

type MobileUpload = { mobileImage: File, mobileImageAlt: string }
type NoMobile = { mobileImage?: never, mobileImageAlt?: never }
export type CreateBannerInput = BannerContent & { image: File } & (MobileUpload | NoMobile)
export type UpdateBannerInput = BannerContent & { image?: File } & (
  | ((MobileUpload | { mobileImage?: never, mobileImageAlt?: string }) & { removeMobileImage?: never })
  | (NoMobile & { removeMobileImage: true })
) & { previousMobileImageId?: string }

export class BannerSaveUnconfirmed extends Error {}

export async function listPublishedArticles(api: AxiosInstance, params: ArticleListParams, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<ArticleList>>('/articles', { params, signal })
  return response.data.data
}

export async function getArticle(api: AxiosInstance, slug: string) {
  const response = await api.get<ApiEnvelope<PublishedArticle>>(`/articles/${encodeURIComponent(slug)}`)
  return response.data.data
}

export async function getCmsDraft(api: AxiosInstance, id: string) {
  const response = await api.get<ApiEnvelope<ArticleDraft>>(`/cms/article-drafts/${encodeURIComponent(id)}`)
  return response.data.data
}

export async function listCmsDrafts(api: AxiosInstance) {
  const response = await api.get<ApiEnvelope<Array<Omit<ArticleDraft, 'payload'>>>>('/cms/article-drafts')
  return response.data.data
}

export async function getCmsArticle(api: AxiosInstance, id: string) {
  const response = await api.get<ApiEnvelope<CmsArticleDetail>>(`/cms/articles/${encodeURIComponent(id)}`)
  return response.data.data
}

export async function listTaxonomy(api: AxiosInstance, resource: TaxonomyResource) {
  const response = await api.get<ApiEnvelope<ArticleTaxonomy[]>>(`/cms/${resource}`)
  return response.data.data
}

export async function createTaxonomy(api: AxiosInstance, resource: TaxonomyResource, name: string) {
  const response = await api.post<ApiEnvelope<ArticleTaxonomy>>(`/cms/${resource}`, { name })
  return response.data.data
}

export async function updateTaxonomy(api: AxiosInstance, resource: TaxonomyResource, id: string, name: string) {
  const response = await api.put<ApiEnvelope<ArticleTaxonomy>>(`/cms/${resource}/${encodeURIComponent(id)}`, { name })
  return response.data.data
}

export async function deleteTaxonomy(api: AxiosInstance, resource: TaxonomyResource, id: string) {
  await api.delete(`/cms/${resource}/${encodeURIComponent(id)}`)
}

export async function listBanners(api: AxiosInstance, signal?: AbortSignal) {
  const response = await api.get<ApiEnvelope<ArticleBanner[]>>('/cms/banners', { signal })
  return response.data.data.map(normalizeBanner)
}

function normalizeBanner(banner: ArticleBanner): ArticleBanner {
  return { ...banner, mobileImage: banner.mobileImage ?? null, mobileImageAlt: banner.mobileImageAlt ?? null, linkUrl: banner.linkUrl ?? null }
}

function bannerFormData(input: UpdateBannerInput) {
  const form = new FormData()
  form.append('title', input.title)
  form.append('description', input.description)
  if (input.linkUrl !== undefined) form.append('linkUrl', input.linkUrl)
  if (input.image) form.append('image', input.image)
  if (input.removeMobileImage) form.append('removeMobileImage', 'true')
  else {
    if (input.mobileImage) form.append('mobileImage', input.mobileImage)
    if (input.mobileImageAlt !== undefined) form.append('mobileImageAlt', input.mobileImageAlt.trim())
  }
  return form
}

function confirmBannerSave(banner: ArticleBanner | undefined, input: UpdateBannerInput) {
  if (!banner?.id || (input.removeMobileImage && (banner.mobileImage !== null || banner.mobileImageAlt !== null))
    // Check the raw response: a missing field does not confirm deletion.
    || (input.linkUrl !== undefined && banner.linkUrl !== (input.linkUrl || null))
    || (input.mobileImageAlt !== undefined && (!banner.mobileImage?.id || !banner.mobileImage.url
      || banner.mobileImageAlt !== input.mobileImageAlt.trim()))
    || (input.mobileImage && banner.mobileImage?.id === input.previousMobileImageId))
    throw new BannerSaveUnconfirmed()
  return normalizeBanner(banner)
}

export async function createBanner(api: AxiosInstance, input: CreateBannerInput) {
  const response = await api.post<ApiEnvelope<ArticleBanner>>('/cms/banners', bannerFormData(input))
  return confirmBannerSave(response.data?.data, input)
}

export async function updateBanner(api: AxiosInstance, id: string, input: UpdateBannerInput) {
  const response = await api.put<ApiEnvelope<ArticleBanner>>(`/cms/banners/${encodeURIComponent(id)}`, bannerFormData(input))
  return confirmBannerSave(response.data?.data, input)
}

export async function deleteBanner(api: AxiosInstance, id: string) {
  await api.delete(`/cms/banners/${encodeURIComponent(id)}`)
}

export async function listArticleAssets(api: AxiosInstance, params: { page: number, kind?: CmsMediaKind, status?: MediaGalleryStatus }) {
  const response = await api.get<ApiEnvelope<CmsMediaList>>('/cms/articles/assets', { params })
  return response.data.data
}

export async function updateArticleAsset(api: AxiosInstance, id: string, input: UpdateArticleMedia) {
  const response = await api.patch<ApiEnvelope<CmsMediaItem>>(`/cms/articles/assets/${encodeURIComponent(id)}`, input)
  return response.data.data
}

export async function deleteArticleAsset(api: AxiosInstance, id: string) {
  await api.delete(`/cms/articles/assets/${encodeURIComponent(id)}`)
}

export async function uploadArticleAsset(api: AxiosInstance, file: File, kind: ArticleAssetKind) {
  const form = new FormData()
  form.append('file', file)
  form.append('kind', kind)
  const response = await api.post<ApiEnvelope<ArticleMedia>>('/cms/articles/assets', form)
  return response.data.data
}

export async function createArticle(api: AxiosInstance, payload: PublishNewArticlePayload) {
  const response = await api.post<ApiEnvelope<CreatedArticle>>('/cms/articles', payload)
  return response.data.data
}

export async function updateArticle(api: AxiosInstance, id: string, payload: UpdateArticlePayload) {
  const response = await api.put<ApiEnvelope<CreatedArticle>>(`/cms/articles/${encodeURIComponent(id)}`, payload)
  return response.data.data
}

export async function deleteArticle(api: AxiosInstance, id: string) {
  await api.delete(`/cms/articles/${encodeURIComponent(id)}`)
}

export async function createArticleDraft(api: AxiosInstance, payload: SaveArticleDraftPayload) {
  const response = await api.post<ApiEnvelope<ArticleDraft>>('/cms/article-drafts', payload)
  return response.data.data
}

export async function updateArticleDraft(api: AxiosInstance, id: string, payload: SaveArticleDraftPayload & { version: number }) {
  const response = await api.put<ApiEnvelope<ArticleDraft>>(`/cms/article-drafts/${encodeURIComponent(id)}`, payload)
  return response.data.data
}

export async function deleteArticleDraft(api: AxiosInstance, id: string) {
  await api.delete(`/cms/article-drafts/${encodeURIComponent(id)}`)
}

export async function publishArticleDraft(api: AxiosInstance, id: string, input: PublishArticleDraftPayload) {
  const response = await api.post<ApiEnvelope<CreatedArticle>>(`/cms/article-drafts/${encodeURIComponent(id)}/publish`, input)
  return response.data.data
}

export async function createArticleRevisionDraft(api: AxiosInstance, articleId: string) {
  const response = await api.post<ApiEnvelope<ArticleDraft>>(`/cms/articles/${encodeURIComponent(articleId)}/draft`)
  return response.data.data
}

export interface CmsArticleList {
  items: Array<(ArticleCard & { status: 'PUBLISHED' | 'SCHEDULED' }) | (ArticleDraft & {
    status: 'DRAFT'
    slug: string
    publishedAt: null
    cover: ArticleMedia | null
    coverImageAlt: string
    category: ArticleTaxonomy | null
    tags: ArticleTaxonomy[]
    banner: ArticleBanner | null
    author: { id: string; name: string; slug: string }
  })>
  pagination: ArticleList['pagination']
  stats: {
    draft: number
    published: number
    scheduled: number
    categories: Array<{ id: string; name: string; published: number; drafts: number; scheduled: number }>
  }
}

export async function listCmsArticles(api: AxiosInstance, params: ArticleListParams) {
  const response = await api.get<ApiEnvelope<CmsArticleList>>('/cms/articles', { params })
  return response.data.data
}
