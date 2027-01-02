import axios from 'axios'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  createArticle,
  deleteArticle,
  getArticle,
  getCmsArticle,
  updateArticle,
  publishArticleDraft,
  uploadArticleAsset,
  type ArticleAssetKind,
} from '~/services/api/articles'
import type { ArticleDraft } from '~/types/article'
import type { ApiErrorResponse } from '#shared/types/api'
import type {
  ArticleMedia,
  ArticleFaq,
  CreateArticlePayload,
  CreatedArticle,
  PublishArticleDraftPayload,
} from '#shared/types/article'
import { articleJsonError, matchesFaq } from '~/utils/article-faq'
import { articleJsonLimit } from '#shared/utils/article-json'
import { cmsDashboardKey } from '~/composables/useCmsDashboard'

type PublishStage = 'idle' | 'cover' | 'body' | 'article' | 'verify'

function errorDetail(error: unknown) {
  if (!axios.isAxiosError<ApiErrorResponse>(error)) return undefined
  return error.response?.data.data?.error ?? error.response?.data.error
}

function errorMessage(error: unknown, stage: PublishStage) {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined
  const detail = errorDetail(error)
  if (error instanceof Error && !axios.isAxiosError(error)) return error.message
  if (status === 401) return 'Sesi berakhir. Silakan masuk kembali sebelum menerbitkan.'
  if (status === 403) return 'Akun ini tidak lagi memiliki akses CMS.'
  if (detail?.code === 'ARTICLE_SLUG_CONFLICT') return 'Slug sudah digunakan artikel lain. Ubah slug lalu coba kembali.'
  if (detail?.code === 'AUTHOR_PROFILE_REQUIRED') return 'Profil penulis akun ini belum lengkap.'
  if (detail?.code === 'DEFAULT_BANNER_NOT_CONFIGURED') return 'Pilih banner karena banner default belum tersedia.'
  if (detail?.code === 'ARTICLE_REVISION_CONFLICT') return 'Artikel berubah saat disimpan. Salin perubahan Anda dan buka ulang versi terbaru sebelum mencoba lagi.'
  if (detail?.code === 'ARTICLE_DRAFT_VERSION_CONFLICT') return 'Versi draft sudah berubah. Salin perubahan dan muat ulang versi server.'
  if (status === 413) return stage === 'cover' || stage === 'body' ? 'Ukuran gambar melebihi batas 5 MB.' : articleJsonError
  if (status === 502 || (axios.isAxiosError(error) && !error.response))
    return 'API belum dapat dihubungi. Data form dan hasil upload yang berhasil tetap disimpan untuk dicoba kembali.'
  return detail?.message || 'Artikel gagal diterbitkan. Periksa kembali data lalu coba lagi.'
}

export function useCreateArticle() {
  const { $api } = useNuxtApp()
  const queryClient = useQueryClient()
  const stage = ref<PublishStage>('idle')
  const fieldErrors = ref<Record<string, string[]>>({})
  const verificationWarning = ref('')
  const publicationUncertain = ref(false)
  const failedStage = ref<PublishStage>('idle')
  const uploadedAssets = new WeakMap<File, ArticleMedia>()
  const draftMutation = useMutation({
    retry: false,
    mutationFn: ({ id, ...input }: PublishArticleDraftPayload & { id: string }) => publishArticleDraft($api, id, input),
  })

  function invalidateArticle(draftId?: string) {
    void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
    void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
    void queryClient.invalidateQueries({ queryKey: ['articles', 'detail'], refetchType: 'inactive' })
    if (draftId) void queryClient.invalidateQueries({ queryKey: ['articles', 'draft', draftId], refetchType: 'inactive' })
  }

  function possiblyWritten(error: unknown) {
    return axios.isAxiosError(error) && (!error.response || error.response.status >= 500)
  }

  async function publishDraft(id: string, version: number, faq: ArticleFaq | null | undefined, scheduledAt?: string) {
    mutation.reset()
    draftMutation.reset()
    fieldErrors.value = {}
    verificationWarning.value = ''
    try {
      const article = await draftMutation.mutateAsync({ id, version, scheduledAt })
      invalidateArticle(id)
      void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-detail', article.id], refetchType: 'inactive' })
      if (!matchesFaq(article.faq, faq) || (!scheduledAt && !await verifyArticle(article.slug, article.title, article.author.id, 0, article.faq)))
        verificationWarning.value = 'Artikel tersimpan, tetapi FAQ belum dapat diverifikasi. Periksa hasil publikasi.'
      return article
    } catch (error) {
      failedStage.value = 'article'
      publicationUncertain.value = possiblyWritten(error)
      fieldErrors.value = errorDetail(error)?.fields ?? {}
      throw error
    }
  }

  async function uploadAsset(file: File, kind: ArticleAssetKind) {
    const existing = uploadedAssets.get(file)
    if (existing) return existing

    const asset = await uploadArticleAsset($api, file, kind)
    uploadedAssets.set(file, asset)
    return asset
  }

  function bodyWithMediaIds(
    html: string,
    mediaIds: Map<string, string>,
    images: ArticleDraft['bodyImages'],
  ) {
    const body = new DOMParser().parseFromString(html, 'text/html').body
    const imagesById = new Map(images.map(image => [image.id, image]))

    for (const image of body.querySelectorAll('img')) {
      const localId = image.dataset.localImageId
      const mediaId = localId ? mediaIds.get(localId) : image.dataset.mediaId
      const alt = localId ? imagesById.get(localId)?.alt : image.alt
      if (!mediaId || !alt)
        throw new Error('Gambar isi belum memiliki file atau teks alternatif yang valid.')

      for (const attribute of [...image.attributes])
        image.removeAttribute(attribute.name)
      image.dataset.mediaId = mediaId
      image.alt = alt
    }
    return body.innerHTML
  }

  async function verifyArticle(slug: string, title: string, authorId: string, bodyImageCount: number, faq: ArticleFaq | null | undefined) {
    try {
      const article = await getArticle($api, slug)
      const body = new DOMParser().parseFromString(article.bodyHtml, 'text/html').body
      const images = [...body.querySelectorAll('img')]
      const bodyIsValid = Boolean(body.textContent?.trim() || images.length)
        && images.length >= bodyImageCount
        && images.every(image => image.dataset.mediaId && image.src.startsWith('https://'))
      return article.title === title && article.author.id === authorId && bodyIsValid && matchesFaq(article.faq, faq) ? article : null
    } catch {
      return null
    }
  }

  const mutation = useMutation({
    retry: false,
    mutationFn: async ({ draft, scheduledAt, privateDetail }: { draft: ArticleDraft; scheduledAt?: string; privateDetail?: boolean }) => {
      stage.value = 'cover'
      const cover = draft.coverFile
        ? await uploadAsset(draft.coverFile, 'ARTICLE_COVER')
        : { id: draft.existingCoverMediaId! }

      stage.value = 'body'
      const bodyAssets = await Promise.all(draft.bodyImages.map(async image => ({
        localId: image.id,
        asset: image.file ? await uploadAsset(image.file, 'ARTICLE_BODY') : { id: image.mediaId! },
      })))
      const bodyMediaIds = new Map(bodyAssets.map(item => [item.localId, item.asset.id]))

      const payload: CreateArticlePayload = {
        faq: draft.faq,
        title: draft.title,
        slug: draft.slug,
        metaDescription: draft.metaDescription,
        ...(draft.seoTitle ? { seoTitle: draft.seoTitle } : {}),
        ...(draft.seoDescription ? { seoDescription: draft.seoDescription } : {}),
        seoKeywords: draft.seoKeywords ?? [],
        coverMediaId: cover.id,
        coverImageAlt: draft.coverImageAlt,
        bodyHtml: bodyWithMediaIds(draft.bodyHtml, bodyMediaIds, draft.bodyImages),
        keyPoints: draft.keyPoints,
        categoryId: draft.categoryId,
        tagIds: draft.tagIds,
        ...(draft.bannerId ? { bannerId: draft.bannerId } : {}),
      }

      if (new TextEncoder().encode(JSON.stringify({ ...payload, scheduledAt })).byteLength > articleJsonLimit)
        throw new Error(articleJsonError)
      stage.value = 'article'
      let article: CreatedArticle
      if (draft.articleId) {
        article = await updateArticle($api, draft.articleId, { ...payload, scheduledAt })
      } else {
        try {
          article = await createArticle($api, { ...payload, scheduledAt })
        } catch (error) {
          if (!possiblyWritten(error) || scheduledAt || draft.faq === undefined) throw error

          stage.value = 'verify'
          const recovered = await verifyArticle(draft.slug, draft.title, draft.authorId, draft.bodyImages.length, draft.faq)
          if (!recovered) throw error
          article = recovered
        }
      }

      if (privateDetail && draft.articleId) {
        stage.value = 'verify'
        const verified = await getCmsArticle($api, draft.articleId).catch(() => null)
        const text = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent
        if (verified) queryClient.setQueryData(['articles', 'cms-detail', article.id], verified)
        if (!verified || verified.title !== draft.title || verified.publishedAt !== article.publishedAt
          || text(verified.bodyHtml) !== text(payload.bodyHtml) || !matchesFaq(verified.faq, draft.faq)) {
          verificationWarning.value = 'Perubahan tersimpan, tetapi isi atau waktu tayang belum dapat diverifikasi. Buka ulang artikel untuk memeriksanya.'
        }
        return article
      }
      if (!matchesFaq(article.faq, draft.faq)) {
        verificationWarning.value = 'Artikel tersimpan, tetapi FAQ belum dapat dikonfirmasi. Periksa hasil publikasi.'
        return article
      }
      if (scheduledAt) return article
      stage.value = 'verify'
      const verified = await verifyArticle(article.slug, article.title, article.author.id, draft.bodyImages.length, article.faq)
      verificationWarning.value = verified
        ? ''
        : 'Artikel tersimpan, tetapi public read belum dapat diverifikasi. Jangan publish ulang sebelum memeriksa slug ini.'
      return article
    },
  })

  const deleteMutation = useMutation({
    retry: false,
    mutationFn: (id: string) => deleteArticle($api, id),
  })

  async function publish(draft: ArticleDraft, scheduledAt?: string, privateDetail?: boolean) {
    mutation.reset()
    fieldErrors.value = {}
    verificationWarning.value = ''
    try {
      const article = await mutation.mutateAsync({ draft, scheduledAt, privateDetail })
      invalidateArticle()
      if (draft.articleId && !privateDetail)
        void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-detail', draft.articleId], refetchType: 'inactive' })
      return article
    } catch (error) {
      failedStage.value = stage.value
      publicationUncertain.value = (stage.value === 'article' || stage.value === 'verify') && possiblyWritten(error)
      fieldErrors.value = errorDetail(error)?.fields ?? {}
      throw error
    } finally {
      stage.value = 'idle'
    }
  }

  async function remove(id: string) {
    deleteMutation.reset()
    await deleteMutation.mutateAsync(id)
    invalidateArticle()
  }

  return {
    publish,
    publishDraft,
    remove,
    isPublishing: computed(() => mutation.isPending.value || draftMutation.isPending.value),
    isDeleting: computed(() => deleteMutation.isPending.value),
    deleteError: computed(() => deleteMutation.error.value),
    publishResult: computed(() => mutation.data.value ?? draftMutation.data.value),
    publishError: computed(() => mutation.error.value ?? draftMutation.error.value),
    publishErrorCode: computed(() => errorDetail(mutation.error.value)?.code),
    publishErrorMessage: computed(() => {
      const error = mutation.error.value ?? draftMutation.error.value
      if (publicationUncertain.value) return 'Hasil publikasi belum dapat dikonfirmasi. Periksa daftar atau detail artikel dan muat ulang sebelum mencoba lagi.'
      return error ? errorMessage(error, failedStage.value) : ''
    }),
    fieldErrors,
    publicationUncertain: readonly(publicationUncertain),
    draftPublishErrorCode: computed(() => errorDetail(draftMutation.error.value)?.code),
    verificationWarning: readonly(verificationWarning),
    stage: readonly(stage),
  }
}
