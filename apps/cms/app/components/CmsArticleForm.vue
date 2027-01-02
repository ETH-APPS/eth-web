<script setup lang="ts">
import type { ArticleBodyImageDraft } from '~/types/article'
import type { ArticleDraft as ArticleDraftRecord, CreatedArticle, PublishedArticle, SaveArticleDraftPayload } from '#shared/types/article'
import { createArticleDraft, createArticleRevisionDraft, getCmsArticle, updateArticleDraft, uploadArticleAsset, deleteArticleDraft } from '~/services/api/articles'
import { cmsDashboardKey } from '~/composables/useCmsDashboard'
import type { ApiErrorDetail, ApiErrorResponse } from '#shared/types/api'
import { articleDeleteMessage } from '~/utils/api-error'
import { toast } from 'vue-sonner'
import { formatArticleSchedule, resolveScheduleChange, toWibScheduleInput } from '~/utils/article-schedule'
import { useQueryClient } from '@tanstack/vue-query'
import { articleJsonError } from '~/utils/article-faq'
import { articleJsonLimit } from '#shared/utils/article-json'
import { bannerImageAccept } from '~/composables/useBannerForm'

import { inputClass, labelClass } from '~/constants/article-form'

const props = defineProps<{
  mode: 'create' | 'edit' | 'draft'
  initial?: PublishedArticle
  initialScheduled?: boolean
  draft?: ArticleDraftRecord
}>()

const emit = defineEmits<{ saved: [article: CreatedArticle] }>()

const initial = props.initial
const draftPayload = props.draft?.payload
const revisionSource = props.mode === 'draft' && !props.draft ? initial : undefined
const isRevision = !!(revisionSource || props.draft?.articleId)
function articleSnapshotSignature(article: PublishedArticle) {
  return JSON.stringify([
    article.updatedAt, article.publishedAt, article.title, article.slug,
    article.metaDescription, article.seoTitle, article.seoDescription, article.seoKeywords,
    article.cover.id, article.coverImageAlt, article.bodyHtml, article.faq,
    article.keyPoints, article.category.id, article.tags.map(tag => tag.id).sort(), article.banner.id,
  ])
}
const faq = useArticleFaq(initial, props.draft)
const { state: faqState, content: faqContent, loading: faqLoading } = faq
const queryClient = useQueryClient()
let faqRequestKeys: number[] = []
const title = ref(initial?.title ?? draftPayload?.title ?? '')
const slug = ref(initial?.slug ?? draftPayload?.slug ?? '')
const slugEdited = ref(false)
const metaDescription = ref(initial?.metaDescription ?? draftPayload?.metaDescription ?? '')
const seoTitle = ref(initial?.seoTitle ?? draftPayload?.seoTitle ?? '')
const seoDescription = ref(initial?.seoDescription ?? draftPayload?.seoDescription ?? '')
const seoKeywordsInput = ref(initial?.seoKeywords.join(', ') ?? draftPayload?.seoKeywords?.join(', ') ?? '')
const coverFile = ref<File | null>(null)
const coverPreview = ref(initial?.cover.url ?? draftPayload?.cover?.url ?? '')
const coverMediaId = ref(initial?.cover.id ?? draftPayload?.coverMediaId ?? '')
const coverAlt = ref(initial?.coverImageAlt ?? draftPayload?.coverImageAlt ?? '')
const bodyHtml = ref(initial?.bodyHtml ?? draftPayload?.bodyHtml ?? '')
const bodyImages = ref<ArticleBodyImageDraft[]>((draftPayload?.bodyHtml || revisionSource?.bodyHtml) && typeof DOMParser !== 'undefined'
  ? [...new DOMParser().parseFromString(bodyHtml.value, 'text/html').body.querySelectorAll('img[data-media-id]')].map((image, index) => ({
      id: `draft-image-${index}`,
      mediaId: image.getAttribute('data-media-id') ?? undefined,
      previewUrl: image.getAttribute('src') ?? '',
      alt: image.getAttribute('alt') ?? '',
    }))
  : [])
const categoryId = ref(initial?.category.id ?? draftPayload?.categoryId ?? '')
const newCategory = ref('')
const addingCategory = ref(false)
const selectedTagIds = ref<string[]>(initial?.tags.map(tag => tag.id) ?? draftPayload?.tagIds ?? [])

const bannerId = ref(initial?.banner.id ?? draftPayload?.bannerId ?? '')
const bannerDialog = ref<HTMLDialogElement | null>(null)
const bannerInput = ref<HTMLInputElement | null>(null)
const initialPoints = initial?.keyPoints.length ? initial.keyPoints : draftPayload?.keyPoints?.length ? draftPayload.keyPoints : ['', '', '']
const keyPoints = ref(initialPoints.map((value, index) => ({ id: index + 1, value })))

const coverInput = ref<HTMLInputElement | null>(null)
const previewDialog = ref<HTMLDialogElement | null>(null)
const notice = ref('')
const canSchedule = props.mode === 'create' || (props.mode === 'draft' && !isRevision)
const currentSchedule = ref(props.initialScheduled ? initial?.publishedAt : undefined)
const publicationTime = ref(initial?.publishedAt)
const scheduleNotice = ref('')
const publicationMode = ref<'now' | 'schedule' | ''>('')
const publicationError = ref('')
const scheduleInput = ref(currentSchedule.value ? toWibScheduleInput(currentSchedule.value) : '')
const scheduleError = ref('')
const savedSchedule = ref<string>()
const scheduledEditPath = ref('')
const publicationReview = useTemplateRef<HTMLDialogElement>('publicationReview')
const pendingScheduledAt = ref<string>()
const reviewTime = ref<string>()
const confirmingPublication = ref(false)
const submitLabel = computed(() => props.mode === 'edit' ? 'Simpan perubahan' : isRevision ? 'Terbitkan revisi' : publicationMode.value === 'schedule' ? 'Jadwalkan artikel' : publicationMode.value === 'now' ? 'Terbitkan artikel' : 'Pilih waktu terbit')
const errors = reactive({ title: '', slug: '', metaDescription: '', seoTitle: '', seoDescription: '', seoKeywords: '', cover: '', coverAlt: '', body: '', category: '', keyPoints: '' })
const { user } = useAuth()
const {
  categories,
  tags: availableTags,
  banners,
  isLoading: isLoadingOptions,
  loadError: optionsError,
  isCreatingCategory,
  isCreatingTag,
  categoryError,
  tagError,
  createCategory,
  createTag,
  createBanner,
  reloadBanners,
} = useArticleOptions()
const bannerForm = useBannerForm({ createBanner, reloadBanners })
const { title: bannerTitle, description: bannerDescription, desktopFile: bannerFile, desktopUrl: bannerPreview,
  errors: bannerErrors, dirty: bannerDirty, busy: isCreatingBanner, uncertain: bannerUncertain,
  checking: bannerChecking, chooseDesktop: handleBannerImage, reset: resetBannerForm, save: saveBanner } = bannerForm
const {
  publish,
  publishDraft,
  remove,
  isDeleting,
  isPublishing: isPublishingArticle,
  publishResult,
  publishErrorMessage,
  publishErrorCode,
  draftPublishErrorCode,
  publicationUncertain,
  fieldErrors,
  verificationWarning,
} = useCreateArticle()
const { $api } = useNuxtApp()
const draftId = ref(props.draft?.id ?? '')
const draftVersion = ref(props.draft?.version ?? 0)
const saveState = ref<'idle' | 'saving' | 'saved' | 'failed' | 'conflict'>('idle')
const liveRevisionConflict = computed(() => draftPublishErrorCode.value === 'ARTICLE_REVISION_CONFLICT')
const isPreparingDraftPublish = ref(false)
const isPublishing = computed(() => confirmingPublication.value || isPreparingDraftPublish.value || isPublishingArticle.value)
const scheduleContentLocked = computed(() => !!scheduledEditPath.value || (canSchedule && confirmingPublication.value && !!pendingScheduledAt.value))
const revisionWriteInProgress = computed(() => isRevision && (saveState.value === 'saving' || isPublishing.value))
const faqBusy = computed(() => isPublishing.value || saveState.value === 'saving' || !!publishResult.value)
const faqSignature = computed(() => JSON.stringify([faqState.value, faqContent.subtitle, faqContent.description,
  faqContent.items.map(({ question, answerHtml }) => [question, answerHtml])]))
const savedFaqSignature = ref(faqSignature.value)
// Fetching the live FAQ for a legacy revision is initialization, not an edit.
watch(faqSignature, () => {
  if (faqLoading.value && faqState.value !== 'unknown') savedFaqSignature.value = faqSignature.value
}, { flush: 'sync' })
let allowLeave = false

function isApiError(error: unknown): ApiErrorDetail | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) return undefined
  const response = (error as { response?: { data?: ApiErrorResponse } }).response
  return response?.data?.data?.error ?? response?.data?.error
}

const bodyText = computed(() => bodyHtml.value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(?:p|h2|h3|div)>/gi, '\n\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim())
const previewTitle = computed(() => title.value.trim() || 'Judul artikel')
const seoKeywords = computed(() => seoKeywordsInput.value.split(',').map(keyword => keyword.trim()).filter(Boolean))
const selectedCategory = computed(() => categories.value.find(item => item.id === categoryId.value))

const formSignature = computed(() => JSON.stringify([
  title.value, slug.value, metaDescription.value, seoTitle.value, seoDescription.value, seoKeywordsInput.value,
  coverMediaId.value, coverPreview.value, coverAlt.value, bodyHtml.value,
  bodyImages.value.map(({ mediaId, previewUrl, alt }) => [mediaId, previewUrl, alt]),
  categoryId.value, [...selectedTagIds.value].sort(), bannerId.value,
  keyPoints.value.map(point => point.value).filter(Boolean), publicationMode.value, scheduleInput.value,
]))
const savedFormSignature = ref(formSignature.value)
const isDirty = computed(() => formSignature.value !== savedFormSignature.value || faqSignature.value !== savedFaqSignature.value)
watch(isDirty, (dirty) => {
  if (dirty && saveState.value === 'saved') saveState.value = 'idle'
})
function toSlug(value: string, keepTrailingHyphen = false) {
  const normalized = value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, 180)
  return keepTrailingHyphen ? normalized : normalized.replace(/-$/, '')
}

watch(title, value => {
  if (!isRevision && !slugEdited.value)
    slug.value = toSlug(value)
})

function handleSlugInput() {
  slugEdited.value = true
  // A trailing separator is expected while the next word is still being typed.
  slug.value = toSlug(slug.value, true)
}

function finalizeSlug() {
  if (!isRevision && slugEdited.value) slug.value = toSlug(slug.value)
}

function handleCoverChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  errors.cover = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    errors.cover = 'Gunakan JPG, PNG, atau WebP maksimal 5 MB.'
    input.value = ''
    return
  }

  if (coverPreview.value)
    URL.revokeObjectURL(coverPreview.value)

  coverFile.value = file
  coverPreview.value = URL.createObjectURL(file)
}

onBeforeUnmount(() => {
  if (coverPreview.value)
    URL.revokeObjectURL(coverPreview.value)
  window.removeEventListener('beforeunload', warnBeforeUnload)
})

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (allowLeave || publishResult.value || (!isDirty.value && !bannerDirty.value && !isCreatingBanner.value && !revisionWriteInProgress.value)) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))

function confirmDiscard() {
  if (isCreatingBanner.value) return false
  if (allowLeave || publishResult.value) return true
  if (revisionWriteInProgress.value) return false
  if (bannerDirty.value) return window.confirm('Perubahan banner belum disimpan. Tetap tinggalkan halaman?')
  if (!isDirty.value) return true
  return window.confirm('Perubahan artikel belum disimpan. Tetap tinggalkan halaman?')
}

onBeforeRouteLeave(confirmDiscard)
onBeforeRouteUpdate((to, from) => to.fullPath.split('#')[0] === from.fullPath.split('#')[0] || confirmDiscard())

async function addCategory() {
  const value = newCategory.value.trim()
  if (!value) return
  try {
    const category = await createCategory(value)
    categoryId.value = category.id
    newCategory.value = ''
    addingCategory.value = false
  } catch {
    // Pesan kegagalan berasal dari mutation state.
  }
}

function openBannerDialog() {
  bannerDialog.value?.showModal()
}

function closeBannerDialog() {
  if (isCreatingBanner.value || bannerChecking.value) return
  if (bannerDirty.value && !window.confirm('Buang perubahan banner yang belum disimpan?')) return
  bannerDialog.value?.close()
  resetBannerForm()
}

async function addBanner() {
  const banner = await saveBanner()
  if (!banner) return
  bannerId.value = banner.id
  bannerDialog.value?.close()
}

function openPreview() {
  previewDialog.value?.showModal()
}

function validate() {
  errors.title = title.value.trim() ? '' : 'Judul artikel wajib diisi.'
  errors.slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.value) ? '' : 'Slug URL wajib diisi dengan huruf kecil, angka, dan tanda hubung.'
  errors.metaDescription = metaDescription.value.trim() ? '' : 'Ringkasan artikel wajib diisi.'
  errors.seoTitle = seoTitle.value && !seoTitle.value.trim() ? 'SEO title cannot contain only spaces.' : ''
  errors.seoDescription = seoDescription.value && !seoDescription.value.trim() ? 'SEO description cannot contain only spaces.' : ''
  errors.seoKeywords = seoKeywordsInput.value.trim() && seoKeywords.value.length === 0
    ? 'Enter keywords or leave this field empty.'
    : seoKeywords.value.length > 20
    ? 'Use no more than 20 keywords.'
    : seoKeywords.value.some(keyword => keyword.length > 100)
      ? 'Each keyword must be 100 characters or fewer.'
      : ''
  errors.cover = coverFile.value || coverMediaId.value ? '' : 'Gambar sampul wajib dipilih.'
  errors.coverAlt = coverAlt.value.trim() ? '' : 'Teks alternatif gambar wajib diisi.'
  errors.body = !bodyText.value && bodyImages.value.length === 0 ? 'Isi artikel wajib diisi.' : bodyHtml.value.length > 500_000 ? 'Isi artikel terlalu panjang.' : ''
  errors.category = categoryId.value ? '' : 'Kategori wajib dipilih.'
  errors.keyPoints = keyPoints.value.some(point => point.value.trim()) ? '' : 'Tambahkan minimal satu poin utama.'
  return Object.values(errors).every(value => !value)
}

function applyApiFieldErrors() {
  faq.applyErrors(fieldErrors.value, faqRequestKeys)
  if (fieldErrors.value.scheduledAt?.length) scheduleError.value = 'Pilih tanggal dan jam tayang yang belum lewat (WIB).'
  if (fieldErrors.value.title?.length) errors.title = 'Judul artikel tidak valid.'
  if (fieldErrors.value.slug?.length) errors.slug = 'Slug artikel tidak valid atau sudah digunakan.'
  if (fieldErrors.value.metaDescription?.length) errors.metaDescription = 'Ringkasan artikel tidak valid.'
  if (fieldErrors.value.seoTitle?.length) errors.seoTitle = 'Invalid SEO title.'
  if (fieldErrors.value.seoDescription?.length) errors.seoDescription = 'Invalid SEO description.'
  if (fieldErrors.value.seoKeywords?.length) errors.seoKeywords = 'Invalid SEO keywords.'
  if (fieldErrors.value.coverMediaId?.length) errors.cover = 'Gambar sampul tidak valid. Pilih ulang gambar.'
  if (fieldErrors.value.coverImageAlt?.length) errors.coverAlt = 'Teks alternatif sampul tidak valid.'
  if (fieldErrors.value.bodyHtml?.length) errors.body = 'Isi atau gambar artikel tidak valid.'
  if (fieldErrors.value.categoryId?.length) errors.category = 'Kategori tidak valid. Pilih kembali kategori.'
  if (fieldErrors.value.keyPoints?.length) errors.keyPoints = 'Poin utama tidak valid.'
}

function draftPayloadSnapshot(faqInput: SaveArticleDraftPayload['faq']): SaveArticleDraftPayload {
  const faqFields = faqInput === undefined ? {} : { faq: faqInput }
  const normalizedBody = typeof DOMParser === 'undefined' ? null : new DOMParser().parseFromString(bodyHtml.value, 'text/html').body
  if (!normalizedBody) return {
    ...faqFields,
    title: title.value || null, slug: slug.value || null, metaDescription: metaDescription.value || null,
    seoTitle: seoTitle.value || null, seoDescription: seoDescription.value || null, seoKeywords: seoKeywords.value,
    coverMediaId: coverMediaId.value || null, coverImageAlt: coverAlt.value || null, bodyHtml: bodyHtml.value || null,
    keyPoints: keyPoints.value.map(point => point.value.trim()).filter(Boolean), categoryId: categoryId.value || null,
    tagIds: selectedTagIds.value, bannerId: bannerId.value || null,
  }
  for (const image of normalizedBody.querySelectorAll('img')) {
    if (image.dataset.localImageId) {
      const draftImage = bodyImages.value.find(item => item.id === image.dataset.localImageId)
      if (draftImage?.mediaId) image.dataset.mediaId = draftImage.mediaId
    }
    image.removeAttribute('data-local-image-id')
  }
  return {
    ...faqFields,
    title: title.value || null, slug: slug.value || null, metaDescription: metaDescription.value || null,
    seoTitle: seoTitle.value || null, seoDescription: seoDescription.value || null,
    seoKeywords: seoKeywords.value, coverMediaId: coverMediaId.value || null, coverImageAlt: coverAlt.value || null,
    bodyHtml: normalizedBody.innerHTML || null, keyPoints: keyPoints.value.map(point => point.value.trim()).filter(Boolean),
    categoryId: categoryId.value || null, tagIds: selectedTagIds.value, bannerId: bannerId.value || null,
  }
}


async function performSave(forPublish = false): Promise<boolean> {
  if (saveState.value === 'conflict') return false
  if (saveState.value === 'saving') return false
  finalizeSlug()
  if (!faq.validate(forPublish)) {
    notice.value = 'Periksa kembali FAQ sebelum menyimpan draft.'
    return false
  }
  fieldErrors.value = {}
  faqRequestKeys = faqContent.items.map(item => item.uiKey)
  const faqInput = faq.snapshot(forPublish)
  saveState.value = 'saving'
  try {
    if (coverFile.value) {
      const uploadedCover = await uploadArticleAsset($api, coverFile.value, 'ARTICLE_COVER')
      coverMediaId.value = uploadedCover.id
      coverPreview.value = uploadedCover.url
      coverFile.value = null
    }
    for (const image of bodyImages.value) {
      if (!image.file || image.mediaId) continue
      const uploadedBodyImage = await uploadArticleAsset($api, image.file, 'ARTICLE_BODY')
      image.mediaId = uploadedBodyImage.id
      image.previewUrl = uploadedBodyImage.url
      image.file = undefined
    }
    const payload = draftPayloadSnapshot(faqInput)
    if (new TextEncoder().encode(JSON.stringify({ ...payload, ...(draftId.value || revisionSource ? { version: draftVersion.value } : {}) })).byteLength > articleJsonLimit) {
      saveState.value = 'failed'
      notice.value = articleJsonError
      return false
    }
    const savingSignature = formSignature.value
    const savingFaqSignature = faqSignature.value
    if (revisionSource && !draftId.value) {
      const live = await getCmsArticle($api, revisionSource.id)
      if (live.status !== 'PUBLISHED' || articleSnapshotSignature(live) !== articleSnapshotSignature(revisionSource)) {
        saveState.value = 'failed'
        notice.value = 'Artikel publik sudah berubah. Salin perubahan Anda sebelum membuka ulang revisi.'
        toast.error(notice.value)
        return false
      }
      const revision = await createArticleRevisionDraft($api, revisionSource.id)
      draftId.value = revision.id
      draftVersion.value = revision.version
      void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
      void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
      // POST is idempotent: another editor may already have saved this revision.
      // A concurrent update after this check is rejected by the PUT version check.
      if (revision.version !== 1) {
        saveState.value = 'conflict'
        notice.value = 'Draft revisi sudah disimpan di tempat lain. Salin perubahan Anda sebelum memuat versi server.'
        toast.error(notice.value)
        return false
      }
      // An external publish can race the initial check and the snapshot POST.
      const latest = await getCmsArticle($api, revisionSource.id)
      if (latest.status !== 'PUBLISHED' || articleSnapshotSignature(latest) !== articleSnapshotSignature(revisionSource)) {
        saveState.value = 'conflict'
        notice.value = 'Artikel publik sudah berubah. Salin perubahan Anda sebelum memuat versi server.'
        toast.error(notice.value)
        return false
      }
    }
    const result = draftId.value
      ? await updateArticleDraft($api, draftId.value, { ...payload, version: draftVersion.value })
      : await createArticleDraft($api, payload)
    draftId.value = result.id
    draftVersion.value = result.version
    savedFormSignature.value = savingSignature
    savedFaqSignature.value = savingFaqSignature
    void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
    void queryClient.invalidateQueries({ queryKey: ['articles', 'draft', result.id], refetchType: 'inactive' })
    void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
    saveState.value = isDirty.value ? 'idle' : 'saved'
    if (isDirty.value) {
      notice.value = 'Draft tersimpan. Simpan kembali perubahan yang dibuat saat penyimpanan berlangsung.'
      return false
    }
    return true
  } catch (error) {
    const detail = isApiError(error)
    if (detail) {
      saveState.value = detail.code === 'ARTICLE_DRAFT_VERSION_CONFLICT' ? 'conflict' : 'failed'
      if (detail.fields) fieldErrors.value = detail.fields
      applyApiFieldErrors()
      notice.value = detail.code === 'ARTICLE_DRAFT_VERSION_CONFLICT'
        ? 'Draft ini diubah di tempat lain. Muat ulang versi server sebelum menyimpan kembali.'
        : detail.message
    } else {
      saveState.value = 'failed'
      notice.value = 'Draft gagal disimpan. Periksa koneksi lalu coba lagi.'
    }
    const response = (error as { response?: { status?: number; config?: { url?: string } } })?.response
    if (response?.status === 413) notice.value = response.config?.url?.endsWith('/assets') ? 'Ukuran gambar melebihi batas 5 MB.' : articleJsonError
    toast.error(notice.value)
    return false
  }
}

async function saveDraftAndExit() {
  if (isPublishing.value) return
  const saved = await performSave()
  if (!saved) return
  toast.success('Draft berhasil disimpan.')
  allowLeave = true
  await navigateTo('/articles')
}

async function reloadServerDraft() {
  if (!draftId.value) return
  if (!window.confirm('Muat versi server? Salin perubahan yang belum disimpan terlebih dahulu.')) return
  allowLeave = true
  window.location.assign(`/articles/${draftId.value}/edit?draft=1`)
}

async function handleDelete() {
  if (isPublishing.value || saveState.value === 'saving') return
  if (props.mode === 'draft' && draftId.value) {
    if (!window.confirm(`Hapus draft “${title.value || 'Tanpa judul'}”? Tindakan ini tidak dapat dibatalkan.`)) return
    try {
      await deleteArticleDraft($api, draftId.value)
      void queryClient.invalidateQueries({ queryKey: cmsDashboardKey })
      void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
      toast.success('Draft berhasil dihapus.')
      allowLeave = true
      await navigateTo('/articles')
    } catch {
      notice.value = 'Draft gagal dihapus. Coba lagi.'
      toast.error(notice.value)
    }
    return
  }
  if (props.mode !== 'edit') return
  if (!initial || !window.confirm(`Hapus artikel "${initial.title}"? Tindakan ini tidak dapat dibatalkan.`)) return
  try {
    await remove(initial.id)
    toast.success('Artikel berhasil dihapus.')
    allowLeave = true
    await navigateTo('/articles')
  } catch (error) {
    notice.value = articleDeleteMessage(error)
    toast.error(notice.value)
  }
}

async function handlePublish() {
  if (isPublishing.value || saveState.value === 'saving' || saveState.value === 'conflict' || liveRevisionConflict.value || publishResult.value || publicationUncertain.value) return
  publicationError.value = ''
  scheduleError.value = ''
  let scheduledAt: string | undefined
  let finalTime: string | undefined
  if (currentSchedule.value && Date.parse(currentSchedule.value) <= Date.now()) {
    confirmingPublication.value = true
    try { await refreshAfterPublication() } finally { confirmingPublication.value = false }
    return
  }
  if (canSchedule && !publicationMode.value) {
    publicationError.value = 'Pilih terbitkan sekarang atau jadwalkan artikel.'
  }
  if (currentSchedule.value || (canSchedule && publicationMode.value === 'schedule')) {
    const schedule = resolveScheduleChange(scheduleInput.value, currentSchedule.value)
    if (!schedule.valid) {
      scheduleError.value = 'Pilih tanggal dan jam tayang yang belum lewat (WIB).'
    } else {
      scheduledAt = 'scheduledAt' in schedule ? schedule.scheduledAt : undefined
      finalTime = schedule.finalTime
    }
  }
  finalizeSlug()
  const validArticle = validate()
  const validFaq = faq.validate(true)
  if (!validArticle || !validFaq || publicationError.value || scheduleError.value) {
    notice.value = 'Periksa kembali kolom yang ditandai sebelum menyimpan artikel.'
    toast.error(notice.value)
    if (publicationError.value) document.getElementById('publication-now')?.focus()
    return
  }
  if (canSchedule || currentSchedule.value) {
    pendingScheduledAt.value = scheduledAt
    reviewTime.value = finalTime
    publicationReview.value?.showModal()
    return
  }
  await publishConfirmed()
}

async function confirmPublication() {
  if (!publicationReview.value?.open || isPublishing.value) return
  const scheduledAt = pendingScheduledAt.value
  if (currentSchedule.value && Date.parse(currentSchedule.value) <= Date.now()) {
    publicationReview.value?.close()
    confirmingPublication.value = true
    try { await refreshAfterPublication() } finally { confirmingPublication.value = false }
    return
  }
  if (scheduledAt && !(new Date(scheduledAt).getTime() > Date.now())) {
    publicationReview.value?.close()
    scheduleError.value = 'Waktu tayang sudah lewat. Pilih tanggal dan jam baru (WIB).'
    return
  }
  confirmingPublication.value = true
  publicationReview.value.close()
  try {
    const scheduledArticle = await publishConfirmed(scheduledAt)
    if (scheduledArticle?.id) await openScheduledEditor(scheduledArticle.id)
  } finally {
    confirmingPublication.value = false
  }
}

async function openScheduledEditor(id: string) {
  allowLeave = true
  // Keep the saved form inert even if the router aborts the transition.
  scheduledEditPath.value = `/articles/${encodeURIComponent(id)}/edit?cms=1`
  try {
    const failure = await navigateTo(scheduledEditPath.value, { replace: true })
    if (failure === undefined) return
  } catch {
    // Saving already succeeded. Leave the edit link in the success panel.
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function refreshAfterPublication() {
  if (!initial) return
  try {
    const latest = await getCmsArticle($api, initial.id)
    queryClient.setQueryData(['articles', 'cms-detail', initial.id], latest)
    void queryClient.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
    currentSchedule.value = latest.status === 'SCHEDULED' ? latest.publishedAt : undefined
    publicationTime.value = latest.publishedAt
    scheduleInput.value = currentSchedule.value ? toWibScheduleInput(currentSchedule.value) : ''
    scheduleError.value = ''
    scheduleNotice.value = currentSchedule.value
      ? 'Waktu tayang berubah. Periksa jadwal terbaru sebelum menyimpan kembali.'
      : 'Artikel sudah tayang dan jadwal tidak dapat diubah lagi. Perubahan isi masih ada di form; pilih Simpan perubahan untuk menyimpannya sebagai artikel terbit.'
  } catch {
    scheduleNotice.value = 'Status terbaru tidak dapat dimuat. Perubahan isi masih ada di form. Periksa sesi atau koneksi, lalu coba lagi.'
  }
}

async function publishConfirmed(scheduledAt?: string) {
  faqRequestKeys = faqContent.items.map(item => item.uiKey)
  if (props.mode === 'draft') {
    if (saveState.value === 'conflict') return
    isPreparingDraftPublish.value = true
    notice.value = ''
    fieldErrors.value = {}
    try {
      // Publish the version that contains the current form, including new body images.
      if (!await performSave(true)) {
        applyApiFieldErrors()
        return
      }
      const article = await publishDraft(draftId.value, draftVersion.value, faq.snapshot(true), scheduledAt)
      if (scheduledAt) savedSchedule.value = article.publishedAt
      emit('saved', article)
      notifyPublication()
      if (canSchedule && scheduledAt) return article
      allowLeave = true
      if (!scheduledAt && !verificationWarning.value) await navigateTo('/articles')
      else window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      applyApiFieldErrors()
      toast.error(publishErrorMessage.value)
      if (draftPublishErrorCode.value === 'ARTICLE_DRAFT_VERSION_CONFLICT') saveState.value = 'conflict'
      // A stale base revision cannot be published, but this draft remains editable.
      if (liveRevisionConflict.value) saveState.value = 'idle'
    } finally {
      isPreparingDraftPublish.value = false
    }
    return
  }
  if (!coverFile.value && !coverMediaId.value) return
  if (!user.value) return

  notice.value = ''
  try {
    const article = await publish({
      ...(props.mode === 'edit' && initial ? { articleId: initial.id } : {}),
      title: title.value.trim(),
      slug: slug.value,
      metaDescription: metaDescription.value.trim(),
      ...(seoTitle.value.trim() ? { seoTitle: seoTitle.value.trim() } : {}),
      ...(seoDescription.value.trim() ? { seoDescription: seoDescription.value.trim() } : {}),
      ...(seoKeywords.value.length ? { seoKeywords: seoKeywords.value } : {}),
      ...(coverFile.value ? { coverFile: coverFile.value } : { existingCoverMediaId: coverMediaId.value }),
      coverImageAlt: coverAlt.value.trim(),
      bodyHtml: bodyHtml.value,
      faq: faq.snapshot(true),
      bodyImages: bodyImages.value,
      keyPoints: keyPoints.value.map(point => point.value.trim()).filter(Boolean),
      categoryId: categoryId.value,
      tagIds: selectedTagIds.value,
      ...(bannerId.value ? { bannerId: bannerId.value } : {}),
      authorId: user.value.id,
    }, scheduledAt, !!currentSchedule.value)
    const scheduledNewArticle = canSchedule && !!scheduledAt
    if (scheduledNewArticle || (Date.parse(article.publishedAt) > Date.now() && (scheduledAt || currentSchedule.value))) savedSchedule.value = article.publishedAt
    if (props.mode === 'edit') {
      currentSchedule.value = savedSchedule.value
      publicationTime.value = article.publishedAt
    }
    scheduleNotice.value = ''
    emit('saved', article)
    notifyPublication()
    if (scheduledNewArticle) return article
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch {
    applyApiFieldErrors()
    toast.error(publishErrorMessage.value)
    if (publishErrorCode.value === 'ARTICLE_ALREADY_PUBLISHED') await refreshAfterPublication()
  }
}

function notifyPublication() {
  if (verificationWarning.value) {
    toast.warning(verificationWarning.value)
    return
  }
  toast.success(savedSchedule.value ? 'Jadwal tayang tersimpan.'
    : props.mode === 'edit' ? 'Perubahan artikel tersimpan.'
      : isRevision ? 'Revisi berhasil diterbitkan.' : 'Artikel berhasil diterbitkan.')
}
</script>

<template>
  <CmsArticleFormLayout
    id="article-create-form"
    :label="mode === 'edit' ? 'ARTIKEL / EDIT' : mode === 'draft' ? 'ARTIKEL / DRAFT' : 'ARTIKEL / BARU'"
    :title="mode === 'edit' ? 'Edit artikel' : isRevision ? 'Edit draft revisi' : mode === 'draft' ? 'Edit draft artikel' : 'Tulis artikel'"
    :busy="scheduleContentLocked"
    @submit="handlePublish"
  >
    <template #toolbar>
        <button v-if="mode !== 'edit' && !publishResult" type="button" :disabled="isPublishing || saveState === 'saving' || saveState === 'saved' || saveState === 'conflict'" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-medium text-primary-600 hover:border-primary-500 disabled:opacity-60" @click="saveDraftAndExit">{{ saveState === 'saving' ? 'Menyimpan…' : 'Simpan sebagai draft' }}</button>
        <button v-if="saveState === 'conflict'" type="button" class="min-h-11 rounded-lg border border-error-600 px-3 text-[11px] text-error-700" @click="reloadServerDraft">Muat ulang versi server</button>
        <button type="button" class="min-h-11 rounded-lg border border-primary-500 px-4 text-[12px] font-semibold text-primary-500 transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="openPreview">Pratinjau</button>
        <button v-if="(mode === 'edit' && initial) || (mode === 'draft' && draftId && !publishResult)" type="button" :disabled="isDeleting || isPublishing || saveState === 'saving'" class="min-h-11 rounded-lg border border-error-600 px-4 text-[12px] font-semibold text-error-700 transition-colors hover:bg-primary-50 disabled:cursor-wait disabled:opacity-60" @click="handleDelete">{{ isDeleting ? 'Menghapus...' : mode === 'draft' ? 'Hapus draft' : 'Hapus artikel' }}</button>
    </template>

    <template #feedback>
    <p v-if="notice" role="alert" class="mb-5 rounded-lg border border-primary-100 bg-primary-50 px-4 py-3 text-[12px] text-primary-600">{{ notice }}</p>
    <CmsArticleFormSuccess v-if="publishResult" :message="savedSchedule ? 'Jadwal tayang tersimpan.' : mode === 'edit' ? 'Perubahan artikel tersimpan.' : isRevision ? 'Revisi berhasil diterbitkan.' : 'Artikel berhasil diterbitkan.'">
      <p v-if="savedSchedule" class="mt-1">Waktu tayang: {{ formatArticleSchedule(savedSchedule) }}.</p>
      <p class="mt-1">{{ publishResult.title }} · ID {{ publishResult.id }} · /artikel/{{ publishResult.slug }}</p>
      <NuxtLink v-if="scheduledEditPath" :to="scheduledEditPath" replace class="mt-2 inline-block font-semibold underline">Buka edit artikel</NuxtLink>
      <NuxtLink v-else-if="savedSchedule || (mode === 'draft' && verificationWarning)" to="/articles" class="mt-2 inline-block font-semibold underline">Lihat daftar artikel</NuxtLink>
    </CmsArticleFormSuccess>
    <p v-if="scheduleNotice" role="alert" class="mb-5 rounded-lg border border-warning-400 bg-[#fffbeb] px-4 py-3 text-[12px] text-warning-700">{{ scheduleNotice }}</p>
    <div v-if="liveRevisionConflict" role="alert" class="mb-5 rounded-lg border border-error-600 bg-primary-50 px-4 py-3 text-[12px] text-error-700">
      <p>Artikel publik sudah berubah sejak draft ini dibuat. Draft tetap tersimpan dan revisi ini tidak dapat diterbitkan. Tinjau versi publik terbaru dan salin pekerjaan Anda sebelum menghapus draft lama dan memulai revisi baru.</p>
      <a v-if="draftPayload?.slug" :href="`https://ethcargoindo.com/artikel/${encodeURIComponent(draftPayload.slug)}`" target="_blank" rel="noopener noreferrer" class="mt-2 inline-flex min-h-11 items-center font-semibold underline">Tinjau artikel publik (tab baru)</a>
    </div>
    <p v-else-if="publishErrorMessage && !(publishErrorCode === 'ARTICLE_ALREADY_PUBLISHED' && scheduleNotice)" role="alert" class="mb-5 rounded-lg border border-error-600 bg-primary-50 px-4 py-3 text-[12px] text-error-700">{{ publishErrorMessage }}</p>
    <p v-if="isRevision && !publishResult" class="mb-5 rounded-lg border border-border-200 bg-bg-100 px-4 py-3 text-[12px] text-text-secondary">Versi publik tetap sama sampai revisi ini diterbitkan.</p>
    <p v-if="verificationWarning" role="alert" class="mb-5 rounded-lg border border-warning-400 bg-[#fffbeb] px-4 py-3 text-[12px] text-warning-700">{{ verificationWarning }}</p>

    <fieldset v-if="canSchedule && !publishResult" :disabled="isPublishing" class="mb-5 rounded-lg border border-border-200 bg-bg-0 px-5 py-4">
      <legend class="px-1 text-[13px] font-semibold text-text-secondary">Waktu terbit</legend>
      <p class="text-[12px] text-text-tertiary">Pilih waktu terbit secara sadar sebelum mengirim artikel.</p>
      <div class="flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-text-secondary">
        <label class="flex min-h-11 cursor-pointer items-center gap-2"><input id="publication-now" v-model="publicationMode" type="radio" name="publication-mode" value="now" :aria-invalid="!!publicationError" :aria-describedby="publicationError ? 'publication-mode-error' : undefined" class="publication-radio size-4 appearance-none rounded-full border border-border-300 bg-white checked:border-4 checked:border-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" @change="publicationError = ''"> Terbitkan sekarang</label>
        <label class="flex min-h-11 cursor-pointer items-center gap-2"><input v-model="publicationMode" type="radio" name="publication-mode" value="schedule" :aria-invalid="!!publicationError" :aria-describedby="publicationError ? 'publication-mode-error' : undefined" class="publication-radio size-4 appearance-none rounded-full border border-border-300 bg-white checked:border-4 checked:border-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" @change="publicationError = ''; scheduleError = ''"> Jadwalkan</label>
      </div>
      <p v-if="publicationError" id="publication-mode-error" role="alert" class="text-[11px] text-error-600">{{ publicationError }}</p>
      <div v-if="publicationMode === 'schedule'" class="mt-2 max-w-xs">
        <p id="article-schedule-label" :class="labelClass">Tanggal dan jam tayang (WIB)</p>
        <CmsArticleSchedulePicker v-model="scheduleInput" :invalid="!!scheduleError" @update:model-value="scheduleError = ''" />
        <p v-if="scheduleError" id="article-schedule-error" class="mt-1 text-[11px] text-error-600">{{ scheduleError }}</p>
      </div>
    </fieldset>

    <fieldset v-if="currentSchedule && !publishResult" :disabled="isPublishing" class="mb-5 min-w-0 rounded-lg border border-border-200 bg-bg-0 px-5 py-4">
      <legend class="px-1 text-[12px] font-semibold text-text-secondary">Terjadwal</legend>
      <p class="text-[12px] text-text-tertiary">Jadwal saat ini: <time :datetime="currentSchedule">{{ formatArticleSchedule(currentSchedule) }}</time>. Artikel belum publik.</p>
      <div class="mt-2 max-w-xs">
        <p id="article-schedule-label" :class="labelClass">Tanggal dan jam tayang (WIB)</p>
        <CmsArticleSchedulePicker v-model="scheduleInput" :invalid="!!scheduleError" @update:model-value="scheduleError = ''" />
        <p v-if="scheduleError" id="article-schedule-error" role="alert" class="mt-1 text-[11px] text-error-600">{{ scheduleError }}</p>
      </div>
    </fieldset>

    </template>
    <template #main>
        <CmsArticleFormPanel heading-id="article-information-title" title="Informasi artikel" description="Informasi utama yang muncul di halaman artikel" wide>
            <div>
              <label for="article-title" :class="labelClass">Judul artikel <span class="text-primary-500">*</span></label>
              <input id="article-title" v-model="title" type="text" maxlength="180" autocomplete="off" placeholder="Contoh: Panduan Memahami Dokumen Impor dari China" :class="inputClass" :aria-invalid="!!errors.title" :aria-describedby="errors.title ? 'article-title-error' : undefined">
              <p v-if="errors.title" id="article-title-error" class="mt-1 text-[11px] text-error-600">{{ errors.title }}</p>
            </div>
            <div>
              <label for="article-slug" :class="labelClass">Slug URL <span class="text-primary-500">*</span></label>
              <input id="article-slug" v-model="slug" type="text" maxlength="180" autocomplete="off" placeholder="panduan-dokumen-impor-china" :readonly="isRevision" :class="inputClass" :aria-invalid="!!errors.slug" :aria-describedby="errors.slug ? 'article-slug-error' : isRevision ? 'revision-slug-help' : undefined" @input="handleSlugInput" @blur="finalizeSlug">
              <p v-if="isRevision" id="revision-slug-help" class="mt-1 text-[11px] text-text-tertiary">Slug artikel terbit tidak dapat diubah.</p>
              <p class="mt-1 break-all text-[10px] text-text-disable">ethcargoindo.com/artikel/{{ slug || 'slug-artikel' }}</p>
              <p v-if="errors.slug" id="article-slug-error" class="mt-1 text-[11px] text-error-600">{{ errors.slug }}</p>
            </div>
            <div>
              <label for="article-summary" :class="labelClass">Ringkasan artikel <span class="text-primary-500">*</span></label>
              <textarea id="article-summary" v-model="metaDescription" rows="2" maxlength="320" placeholder="Ringkasan singkat yang tampil di halaman artikel" :class="[inputClass, 'min-h-[60px] resize-y']" :aria-invalid="!!errors.metaDescription" :aria-describedby="errors.metaDescription ? 'article-summary-error' : undefined" />
              <p v-if="errors.metaDescription" id="article-summary-error" class="mt-1 text-[11px] text-error-600">{{ errors.metaDescription }}</p>
            </div>
            <div>
              <label for="article-cover" :class="labelClass">Gambar sampul <span class="text-primary-500">*</span></label>
              <input id="article-cover" ref="coverInput" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="handleCoverChange">
              <div class="mt-2 flex flex-wrap items-center gap-4 rounded-lg border border-dashed border-border-300 p-3">
                <img v-if="coverPreview" :src="coverPreview" :alt="coverAlt || 'Pratinjau gambar sampul'" class="h-[66px] w-[100px] rounded object-cover">
                <div v-else class="flex h-[66px] w-[100px] items-center justify-center rounded bg-bg-100 text-[11px] text-text-disable">JPG / PNG / WebP</div>
                <div class="min-w-0 flex-1 text-[11px]">
                  <p class="truncate font-medium text-text-secondary">{{ coverFile?.name || 'Belum ada gambar sampul' }}</p>
                  <p class="mt-1 text-text-disable">Maksimal 5 MB · JPG, PNG, atau WebP</p>
                  <button type="button" class="mt-1 min-h-8 font-medium text-primary-500 hover:underline focus-visible:outline-2 focus-visible:outline-primary-500" @click="coverInput?.click()">{{ coverFile ? 'Ganti gambar' : 'Pilih gambar' }}</button>
                </div>
              </div>
              <p v-if="errors.cover" class="mt-1 text-[11px] text-error-600">{{ errors.cover }}</p>
              <label for="article-cover-alt" :class="[labelClass, 'mt-4']">Teks alternatif gambar <span class="text-primary-500">*</span></label>
              <input id="article-cover-alt" v-model="coverAlt" type="text" maxlength="300" placeholder="Jelaskan gambar sampul untuk aksesibilitas" :class="inputClass" :aria-invalid="!!errors.coverAlt">
              <p v-if="errors.coverAlt" class="mt-1 text-[11px] text-error-600">{{ errors.coverAlt }}</p>
            </div>
        </CmsArticleFormPanel>

        <CmsArticleBodyField v-model="bodyHtml" v-model:images="bodyImages" :error="errors.body" />

        <CmsArticleFaqFields :faq="faq" :busy="faqBusy" :can-load-live="!!(draft?.articleId && draftPayload?.slug)" />

    </template>
    <template #aside>
        <CmsArticleFormPanel heading-id="publication-title" title="Publikasi">
          <template #full>
          <dl class="space-y-3 px-5 py-5 text-[11px]">
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Status</dt><dd class="text-right font-medium text-text-secondary">{{ currentSchedule ? 'Terjadwal' : publicationTime ? 'Terbit' : 'Belum diterbitkan' }}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Penulis</dt><dd class="text-right font-medium text-text-secondary">{{ user ? [user.firstName, user.lastName].filter(Boolean).join(' ') : 'Dari akun CMS' }}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">{{ currentSchedule ? 'Waktu tayang' : 'Tanggal terbit' }}</dt><dd class="text-right font-medium text-text-secondary"><time v-if="publicationTime" :datetime="publicationTime">{{ formatArticleSchedule(publicationTime) }}</time><template v-else>Setelah dipublikasikan</template></dd></div>
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Visibilitas</dt><dd class="text-right font-medium text-text-secondary">{{ publicationTime && !currentSchedule ? 'Publik' : 'Publik saat terbit' }}</dd></div>
          </dl>
          </template>
        </CmsArticleFormPanel>

        <CmsArticleFormPanel heading-id="grouping-title" title="Pengelompokan">
            <p v-if="optionsError" role="alert" class="rounded-lg border border-error-600 bg-primary-50 px-3 py-2 text-[11px] text-error-700">
              Kategori, tag, atau banner belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.
            </p>
            <div>
              <label for="article-category" :class="labelClass">Kategori <span class="text-primary-500">*</span></label>
              <select id="article-category" v-model="categoryId" :disabled="isLoadingOptions" :class="[inputClass, 'min-h-10 disabled:cursor-wait disabled:text-text-disable']" :aria-invalid="!!errors.category">
                <option value="" disabled>{{ isLoadingOptions ? 'Memuat kategori...' : 'Pilih kategori' }}</option>
                <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
              </select>
              <button type="button" :aria-expanded="addingCategory" class="mt-2 min-h-11 min-w-11 text-[11px] font-medium text-primary-500 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="addingCategory = !addingCategory">+ Tambah kategori</button>
              <div v-if="addingCategory" class="flex gap-2">
                <input v-model="newCategory" type="text" maxlength="100" aria-label="Nama kategori baru" placeholder="Nama kategori" :class="[inputClass, '!mt-0 min-w-0 flex-1']" @keydown.enter.prevent="addCategory">
                <button type="button" :disabled="isCreatingCategory" class="min-h-10 rounded-lg border border-primary-200 px-3 text-[11px] text-primary-500 disabled:cursor-wait disabled:opacity-60" @click="addCategory">{{ isCreatingCategory ? 'Menyimpan...' : 'Tambah' }}</button>
              </div>
              <p v-if="categoryError" class="mt-1 text-[11px] text-error-600">Kategori gagal ditambahkan. Periksa nama lalu coba kembali.</p>
              <p v-if="errors.category" class="mt-1 text-[11px] text-error-600">{{ errors.category }}</p>
            </div>
            <CmsArticleTagFields
              v-model="selectedTagIds" :available-tags="availableTags" :is-loading-options="isLoadingOptions"
              :is-creating-tag="isCreatingTag" :tag-error="tagError" :create-tag="createTag"
            />

            <div>
              <label for="article-banner" :class="labelClass">Banner CTA</label>
              <select id="article-banner" v-model="bannerId" :disabled="isLoadingOptions" :class="[inputClass, 'min-h-10 disabled:cursor-wait disabled:text-text-disable']">
                <option value="">Gunakan banner default</option>
                <option v-for="banner in banners" :key="banner.id" :value="banner.id">{{ banner.title }}{{ banner.isDefault ? ' (Default)' : '' }}</option>
              </select>
              <button type="button" class="mt-2 min-h-11 min-w-11 text-[11px] font-medium text-primary-500 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="openBannerDialog">+ Tambah banner</button>
            </div>
            <p class="text-[10px] leading-relaxed text-text-disable">Kategori, tag, dan banner baru langsung disimpan ke API.</p>
        </CmsArticleFormPanel>

        <CmsArticleKeyPoints v-model="keyPoints" :error="errors.keyPoints" />

        <CmsArticleSeoFields
          v-model:title="seoTitle" v-model:description="seoDescription" v-model:keywords="seoKeywordsInput" :errors="errors"
        />

    </template>

    <dialog ref="previewDialog" aria-labelledby="article-preview-title" class="m-auto max-h-[90vh] w-[min(92vw,760px)] overflow-y-auto rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40">
      <div class="sticky top-0 flex items-center justify-between gap-4 border-b border-border-200 bg-bg-0 px-5 py-4">
        <h2 id="article-preview-title" class="text-[18px] font-semibold text-text-secondary">Pratinjau artikel</h2>
        <button type="button" aria-label="Tutup pratinjau" class="flex size-10 items-center justify-center rounded-lg text-[24px] text-text-tertiary focus-visible:outline-2 focus-visible:outline-primary-500" @click="previewDialog?.close()">×</button>
      </div>
      <div class="space-y-4 px-5 py-6 sm:px-8">
        <p class="text-[11px] font-semibold uppercase tracking-wider text-primary-500">{{ selectedCategory?.name || 'Kategori artikel' }}</p>
        <h3 class="text-[28px] font-semibold leading-tight text-text-secondary">{{ previewTitle }}</h3>
        <p class="text-[14px] text-text-tertiary">{{ metaDescription || 'Ringkasan artikel akan tampil di sini.' }}</p>
        <img v-if="coverPreview" :src="coverPreview" :alt="coverAlt || 'Gambar sampul artikel'" class="max-h-[320px] w-full rounded-lg object-cover">
        <div v-if="bodyHtml" class="article-preview text-[14px] leading-7 text-text-secondary" v-html="bodyHtml" />
        <p v-else class="text-[14px] leading-7 text-text-secondary">Isi artikel akan tampil di sini.</p>
        <ul v-if="keyPoints.some(point => point.value.trim())" class="list-disc space-y-1 pl-5 text-[13px] text-text-secondary"><li v-for="point in keyPoints.filter(item => item.value.trim())" :key="point.id">{{ point.value }}</li></ul>
        <section v-if="faqState === 'enabled'" class="min-w-0 space-y-3 border-t border-border-200 pt-4 text-sm wrap-anywhere" aria-labelledby="faq-preview-title">
          <h3 id="faq-preview-title" class="font-semibold text-primary-600">FAQ Artikel</h3>
          <p class="text-xs text-text-tertiary">Pratinjau editor; validasi akhir dilakukan saat publikasi.</p>
          <p v-if="faqContent.subtitle" class="font-semibold">{{ faqContent.subtitle }}</p>
          <p v-if="faqContent.description" class="whitespace-pre-wrap">{{ faqContent.description }}</p>
          <div v-for="item in faqContent.items" :key="item.uiKey" class="space-y-1">
            <p class="font-semibold">{{ item.question || 'Pertanyaan belum diisi' }}</p>
            <CmsArticleFaqPreview v-if="item.answerHtml" :html="item.answerHtml" />
          </div>
        </section>
      </div>
    </dialog>

    <dialog
      ref="bannerDialog"
      aria-labelledby="banner-dialog-title"
      class="m-auto max-h-[90dvh] w-[min(92vw,520px)] overflow-y-auto rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40"
      @cancel.prevent="closeBannerDialog"
    >
      <form novalidate class="p-5 sm:p-6" @submit.prevent="addBanner">
        <h2 id="banner-dialog-title" class="text-lg font-semibold text-primary-500">Tambah banner CTA</h2>
        <p class="mt-1 text-[11px] text-text-disable">Alamat email banner tetap menggunakan konfigurasi frontend.</p>

        <fieldset :disabled="isCreatingBanner" class="min-w-0">
        <label for="banner-title" :class="[labelClass, 'mt-5']">Judul banner <span class="text-primary-500">*</span></label>
        <input id="banner-title" v-model="bannerTitle" type="text" required maxlength="180" placeholder="Konsultasikan kebutuhan impor Anda" :class="[inputClass, 'min-h-11']" :aria-invalid="!!bannerErrors.title" :aria-describedby="bannerErrors.title ? 'dialog-banner-title-error' : undefined">
        <p v-if="bannerErrors.title" id="dialog-banner-title-error" role="alert" class="mt-1 text-[11px] text-error-600">{{ bannerErrors.title }}</p>

        <label for="banner-description" :class="[labelClass, 'mt-4']">Deskripsi <span class="text-primary-500">*</span></label>
        <textarea id="banner-description" v-model="bannerDescription" required rows="3" maxlength="1000" placeholder="Deskripsi singkat banner" :class="[inputClass, 'resize-y']" :aria-invalid="!!bannerErrors.description" :aria-describedby="bannerErrors.description ? 'dialog-banner-description-error' : undefined" />
        <p v-if="bannerErrors.description" id="dialog-banner-description-error" role="alert" class="mt-1 text-[11px] text-error-600">{{ bannerErrors.description }}</p>

        <CmsBannerLinkField class="mt-4" :form="bannerForm" />

        <p :class="[labelClass, 'mt-4']">Gambar banner <span class="text-primary-500">*</span></p>
        <input ref="bannerInput" type="file" :accept="bannerImageAccept" aria-label="Gambar banner" tabindex="-1" class="sr-only" @change="handleBannerImage">
        <div class="mt-2 flex items-center gap-3 rounded-lg border border-dashed border-border-300 p-3">
          <img v-if="bannerPreview" :src="bannerPreview" alt="Pratinjau banner" class="h-20 w-28 rounded object-contain">
          <div v-else class="flex h-20 w-28 items-center justify-center rounded bg-bg-100 text-[10px] text-text-disable">JPG / PNG / WebP</div>
          <div class="min-w-0 flex-1 text-[11px]">
            <p class="wrap-anywhere text-text-secondary">{{ bannerFile?.name || 'Belum ada gambar' }}</p>
            <button type="button" :aria-describedby="bannerErrors.image ? 'dialog-banner-image-error' : undefined" class="cms-file-picker-trigger" @click="bannerInput?.click()">
              <span class="cms-file-picker-label">Pilih file</span>
            </button>
          </div>
        </div>
        <p v-if="bannerErrors.image" id="dialog-banner-image-error" role="alert" class="mt-1 text-[11px] text-error-600">{{ bannerErrors.image }}</p>
        <CmsBannerMobileFields class="mt-4" :form="bannerForm" />
        </fieldset>
        <CmsBannerSaveFeedback class="mt-3" :form="bannerForm" />

        <div class="mt-6 flex justify-end gap-2">
          <button type="button" :disabled="isCreatingBanner || bannerChecking" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] text-text-secondary disabled:opacity-60" @click="closeBannerDialog">Batal</button>
          <button type="submit" :disabled="isCreatingBanner || bannerUncertain || bannerChecking" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white disabled:opacity-60">{{ isCreatingBanner ? 'Mengunggah...' : 'Simpan banner' }}</button>
        </div>
      </form>
    </dialog>
    <dialog ref="publicationReview" aria-labelledby="publication-review-title" class="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-border-200 bg-white p-5 text-text-secondary shadow-xl backdrop:bg-black/40 sm:p-6">
      <h2 id="publication-review-title" class="text-[18px] font-semibold">Periksa waktu terbit</h2>
      <p class="mt-3 text-[13px] font-medium">{{ title.trim() }}</p>
      <p class="mt-1 break-all text-[11px] text-text-tertiary">/artikel/{{ slug }}</p>
      <p v-if="reviewTime" class="mt-4 rounded-lg bg-primary-50 p-3 text-[13px] text-primary-600">Artikel akan tayang pada <strong>{{ formatArticleSchedule(reviewTime) }}</strong>.</p>
      <p v-else class="mt-4 rounded-lg bg-[#fffbeb] p-3 text-[13px] text-warning-700">Artikel akan langsung terlihat oleh publik setelah Anda mengonfirmasi.</p>
      <div class="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" @click="publicationReview?.close()">Kembali dan periksa</button>
        <button type="button" :disabled="isPublishing" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:opacity-60" @click="confirmPublication">{{ currentSchedule ? 'Simpan, tetap terjadwal' : reviewTime ? 'Ya, jadwalkan' : 'Ya, terbitkan sekarang' }}</button>
      </div>
    </dialog>
    <CmsArticleFormSubmit
      v-if="!publishResult"
      :disabled="isPublishing || publicationUncertain || saveState === 'saving' || saveState === 'conflict' || liveRevisionConflict"
      :label="submitLabel"
      :expanded="isRevision || !!currentSchedule || (canSchedule && publicationMode !== 'now')"
    />
  </CmsArticleFormLayout>
</template>

<style scoped>
@media (forced-colors: active) {
  .publication-radio { appearance: auto; }
}

.article-preview :deep(h2) {
  margin-top: 1.25rem;
  font-size: 1.25rem;
  font-weight: 600;
}

.article-preview :deep(h3) {
  margin-top: 1rem;
  font-size: 1rem;
  font-weight: 600;
}

.article-preview :deep(img) {
  max-width: 100%;
  height: auto;
  margin: 1rem 0;
  border-radius: 0.5rem;
}

.article-preview :deep(a) {
  color: var(--color-primary-500);
  text-decoration: underline;
}

.article-preview :deep(ul) { list-style: disc; padding-left: 1.5rem; }
.article-preview :deep(ol) { list-style: decimal; padding-left: 1.5rem; }
.article-preview :deep(table) { display: block; max-width: 100%; margin: 1rem 0; overflow-x: auto; border-collapse: collapse; }
.article-preview :deep(th),
.article-preview :deep(td) { min-width: 6rem; border: 1px solid var(--color-border-200); padding: 0.5rem; text-align: left; vertical-align: top; }
.article-preview :deep(th) { background: var(--color-bg-100); font-weight: 600; }
</style>
