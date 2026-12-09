<script setup lang="ts">
import type { ArticleBodyImageDraft } from '~/types/article'
import type { ArticleDraft as ArticleDraftRecord, CreatedArticle, PublishedArticle, SaveArticleDraftPayload } from '#shared/types/article'
import { createArticleDraft, createArticleRevisionDraft, getCmsArticle, updateArticleDraft, uploadArticleAsset, deleteArticleDraft } from '~/services/api/articles'
import type { ApiErrorDetail, ApiErrorResponse } from '#shared/types/api'
import { articleDeleteMessage } from '~/utils/api-error'
import { Send } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { formatArticleSchedule, resolveScheduleChange, toWibScheduleInput } from '~/utils/article-schedule'
import { useQueryClient } from '@tanstack/vue-query'
import { articleJsonError, faqLimits } from '~/utils/article-faq'
import { articleJsonLimit } from '#shared/utils/article-json'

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
const { state: faqState, content: faqContent, errors: faqErrors, panel: faqPanel, loading: faqLoading } = faq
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
const tagToAdd = ref('')
const newTag = ref('')
const addingTag = ref(false)
const bannerId = ref(initial?.banner.id ?? draftPayload?.bannerId ?? '')
const bannerDialog = ref<HTMLDialogElement | null>(null)
const bannerTitle = ref('')
const bannerDescription = ref('')
const bannerFile = ref<File | null>(null)
const bannerPreview = ref('')
const bannerInput = ref<HTMLInputElement | null>(null)
const bannerErrors = reactive({ title: '', description: '', image: '' })
const initialPoints = initial?.keyPoints.length ? initial.keyPoints : draftPayload?.keyPoints?.length ? draftPayload.keyPoints : ['', '', '']
const keyPoints = ref(initialPoints.map((value, index) => ({ id: index + 1, value })))
let nextPointId = initialPoints.length + 1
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
  isCreatingBanner,
  categoryError,
  tagError,
  bannerError,
  createCategory,
  createTag,
  createBanner,
} = useArticleOptions()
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
const revisionWriteInProgress = computed(() => isRevision && (saveState.value === 'saving' || isPublishing.value))
const faqBusy = computed(() => isPublishing.value || saveState.value === 'saving' || !!publishResult.value)
const faqSignature = computed(() => JSON.stringify([faqState.value, faqContent.subtitle, faqContent.description,
  faqContent.items.map(({ question, answerHtml }) => [question, answerHtml])]))
const savedFaqSignature = ref(faqSignature.value)
// Fetching the live FAQ for a legacy revision is initialization, not an edit.
watch(faqSignature, () => {
  if (faqLoading.value && faqState.value !== 'unknown') savedFaqSignature.value = faqSignature.value
}, { flush: 'sync' })
function toggleFaq(enabled: boolean) {
  faqErrors.value = {}
  faq.toggle(enabled)
}
function moveFaq(index: number, direction: number) {
  const items = faqContent.items
  const target = index + direction
  if (faqBusy.value || target < 0 || target >= items.length) return
  const active = document.activeElement as HTMLElement | null
  const [item] = items.splice(index, 1)
  if (item) items.splice(target, 0, item)
  void nextTick(() => {
    if (active?.isConnected && !active.matches(':disabled')) active.focus()
    else document.getElementById(`faq-${item?.uiKey}-question`)?.focus()
  })
}
function removeFaq(index: number) {
  const item = faqContent.items[index]
  if (!item || faqBusy.value) return
  if ((item.question.trim() || item.answerHtml.replace(/<p><\/p>/g, '').trim()) && !window.confirm('Hapus pertanyaan beserta jawabannya?')) return
  faqContent.items.splice(index, 1)
  delete faqErrors.value[`${item.uiKey}.question`]
  delete faqErrors.value[`${item.uiKey}.answerHtml`]
  void nextTick(() => document.getElementById('faq-add')?.focus())
}
function addFaq() {
  if (faqBusy.value || faqContent.items.length >= faqLimits.items) return
  const item = faq.newItem()
  faqContent.items.push(item)
  void nextTick(() => document.getElementById(`faq-${item.uiKey}-question`)?.focus())
}
let allowLeave = false

function isApiError(error: unknown): ApiErrorDetail | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) return undefined
  const response = (error as { response?: { data?: ApiErrorResponse } }).response
  return response?.data?.data?.error ?? response?.data?.error
}

const inputClass = 'mt-2 w-full rounded-lg border border-border-200 bg-bg-0 px-3 py-2.5 text-[12px] text-text-secondary outline-none transition-colors placeholder:text-text-disable focus:border-primary-500 focus:ring-2 focus:ring-primary-100'
const labelClass = 'block text-[11px] font-semibold text-text-tertiary'
const bodyText = computed(() => bodyHtml.value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(?:p|h2|h3|div)>/gi, '\n\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim())
const previewTitle = computed(() => title.value.trim() || 'Judul artikel')
const seoKeywords = computed(() => seoKeywordsInput.value.split(',').map(keyword => keyword.trim()).filter(Boolean))
const selectedCategory = computed(() => categories.value.find(item => item.id === categoryId.value))
const selectedTags = computed(() => availableTags.value.filter(item => selectedTagIds.value.includes(item.id)))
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
  if (bannerPreview.value)
    URL.revokeObjectURL(bannerPreview.value)
  window.removeEventListener('beforeunload', warnBeforeUnload)
})

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (allowLeave || publishResult.value || (!isDirty.value && !revisionWriteInProgress.value)) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))

function confirmDiscard() {
  if (allowLeave || publishResult.value) return true
  if (revisionWriteInProgress.value) return false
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

function selectTag() {
  if (tagToAdd.value && !selectedTagIds.value.includes(tagToAdd.value))
    selectedTagIds.value.push(tagToAdd.value)
  tagToAdd.value = ''
}

function removeTag(id: string) {
  selectedTagIds.value = selectedTagIds.value.filter(value => value !== id)
}

async function addTag() {
  const value = newTag.value.trim()
  if (!value) return
  try {
    const tag = await createTag(value)
    if (!selectedTagIds.value.includes(tag.id))
      selectedTagIds.value.push(tag.id)
    newTag.value = ''
    addingTag.value = false
  } catch {
    // Pesan kegagalan berasal dari mutation state.
  }
}

function openBannerDialog() {
  bannerErrors.title = ''
  bannerErrors.description = ''
  bannerErrors.image = ''
  bannerDialog.value?.showModal()
}

function handleBannerImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    bannerErrors.image = 'Gunakan JPG, PNG, atau WebP maksimal 5 MB.'
    return
  }
  if (bannerPreview.value)
    URL.revokeObjectURL(bannerPreview.value)
  bannerFile.value = file
  bannerPreview.value = URL.createObjectURL(file)
  bannerErrors.image = ''
}

function resetBannerForm() {
  if (bannerPreview.value)
    URL.revokeObjectURL(bannerPreview.value)
  bannerTitle.value = ''
  bannerDescription.value = ''
  bannerFile.value = null
  bannerPreview.value = ''
  bannerErrors.title = ''
  bannerErrors.description = ''
  bannerErrors.image = ''
}

function closeBannerDialog() {
  bannerDialog.value?.close()
  resetBannerForm()
}

async function addBanner() {
  bannerErrors.title = bannerTitle.value.trim() ? '' : 'Judul banner wajib diisi.'
  bannerErrors.description = bannerDescription.value.trim() ? '' : 'Deskripsi banner wajib diisi.'
  bannerErrors.image = bannerFile.value ? '' : 'Gambar banner wajib dipilih.'
  if (Object.values(bannerErrors).some(Boolean) || !bannerFile.value) return

  try {
    const banner = await createBanner({
      title: bannerTitle.value.trim(),
      description: bannerDescription.value.trim(),
      image: bannerFile.value,
    })
    bannerId.value = banner.id
    bannerDialog.value?.close()
    resetBannerForm()
  } catch {
    // Pesan kegagalan berasal dari mutation state.
  }
}

function addKeyPoint() {
  keyPoints.value.push({ id: nextPointId++, value: '' })
}

function removeKeyPoint(id: number) {
  if (keyPoints.value.length > 1)
    keyPoints.value = keyPoints.value.filter(point => point.id !== id)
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
  if (isPublishing.value) return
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
  publicationReview.value?.close()
  confirmingPublication.value = true
  try {
    await publishConfirmed(scheduledAt)
  } finally {
    confirmingPublication.value = false
  }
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
    if (Date.parse(article.publishedAt) > Date.now() && (scheduledAt || currentSchedule.value)) savedSchedule.value = article.publishedAt
    if (props.mode === 'edit') {
      currentSchedule.value = savedSchedule.value
      publicationTime.value = article.publishedAt
    }
    scheduleNotice.value = ''
    emit('saved', article)
    notifyPublication()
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
  <form id="article-create-form" class="mx-auto w-full max-w-[1400px]" novalidate @submit.prevent="handlePublish">
    <div class="mb-7 flex flex-wrap items-end justify-between gap-5">
      <div>
        <p class="text-[10px] font-semibold uppercase tracking-[0.17em] text-primary-500">{{ mode === 'edit' ? 'ARTIKEL / EDIT' : mode === 'draft' ? 'ARTIKEL / DRAFT' : 'ARTIKEL / BARU' }}</p>
        <h1 class="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.04em] text-black sm:text-[32px]">{{ mode === 'edit' ? 'Edit artikel' : isRevision ? 'Edit draft revisi' : mode === 'draft' ? 'Edit draft artikel' : 'Tulis artikel' }}</h1>
        <p class="mt-1 text-[12px] text-text-disable">Susun konten dan periksa tampilannya sebelum dipublikasikan.</p>
      </div>
      <div class="flex w-full flex-wrap gap-2 sm:w-auto">
        <button v-if="mode !== 'edit' && !publishResult" type="button" :disabled="isPublishing || saveState === 'saving' || saveState === 'saved' || saveState === 'conflict'" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-medium text-primary-600 hover:border-primary-500 disabled:opacity-60" @click="saveDraftAndExit">{{ saveState === 'saving' ? 'Menyimpan…' : 'Simpan sebagai draft' }}</button>
        <button v-if="saveState === 'conflict'" type="button" class="min-h-11 rounded-lg border border-error-600 px-3 text-[11px] text-error-700" @click="reloadServerDraft">Muat ulang versi server</button>
        <button type="button" class="min-h-11 rounded-lg border border-primary-500 px-4 text-[12px] font-semibold text-primary-500 transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="openPreview">Pratinjau</button>
        <button v-if="(mode === 'edit' && initial) || (mode === 'draft' && draftId && !publishResult)" type="button" :disabled="isDeleting || isPublishing || saveState === 'saving'" class="min-h-11 rounded-lg border border-error-600 px-4 text-[12px] font-semibold text-error-700 transition-colors hover:bg-primary-50 disabled:cursor-wait disabled:opacity-60" @click="handleDelete">{{ isDeleting ? 'Menghapus...' : mode === 'draft' ? 'Hapus draft' : 'Hapus artikel' }}</button>
      </div>
    </div>

    <p v-if="notice" role="alert" class="mb-5 rounded-lg border border-primary-100 bg-primary-50 px-4 py-3 text-[12px] text-primary-600">{{ notice }}</p>
    <div v-if="publishResult" role="status" class="mb-5 rounded-lg border border-[#b9e4cc] bg-[#effaf4] px-4 py-3 text-[12px] text-[#187548]">
      <p class="font-semibold">{{ savedSchedule ? 'Jadwal tayang tersimpan.' : mode === 'edit' ? 'Perubahan artikel tersimpan.' : isRevision ? 'Revisi berhasil diterbitkan.' : 'Artikel berhasil diterbitkan.' }}</p>
      <p v-if="savedSchedule" class="mt-1">Waktu tayang: {{ formatArticleSchedule(savedSchedule) }}.</p>
      <p class="mt-1">{{ publishResult.title }} · ID {{ publishResult.id }} · /artikel/{{ publishResult.slug }}</p>
      <NuxtLink v-if="savedSchedule || (mode === 'draft' && verificationWarning)" to="/articles" class="mt-2 inline-block font-semibold underline">Lihat daftar artikel</NuxtLink>
    </div>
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

    <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_315px]">
      <div class="min-w-0 space-y-4">
        <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="article-information-title">
          <div class="border-b border-border-200 px-5 py-5 sm:px-6">
            <h2 id="article-information-title" class="text-[16px] font-semibold text-primary-500">Informasi artikel</h2>
            <p class="mt-1 text-[11px] text-text-disable">Informasi utama yang muncul di halaman artikel</p>
          </div>
          <div class="space-y-5 px-5 py-5 sm:px-6">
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
          </div>
        </section>

        <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="article-body-title">
          <div class="border-b border-border-200 px-5 py-5 sm:px-6">
            <h2 id="article-body-title" class="text-[16px] font-semibold text-primary-500">Isi artikel</h2>
            <p class="mt-1 text-[11px] text-text-disable">Gunakan paragraf, heading, tautan, dan tombol perataan untuk menyusun isi artikel.</p>
          </div>
          <CmsArticleEditor v-model="bodyHtml" v-model:images="bodyImages" />
          <p v-if="errors.body" class="border-t border-border-200 px-5 py-2 text-[11px] text-error-600">{{ errors.body }}</p>
        </section>

        <section ref="faqPanel" tabindex="-1" class="min-w-0 rounded-lg border border-border-200 bg-bg-0" aria-labelledby="faq-title">
          <header class="border-b border-border-200 px-4 py-5 sm:px-6">
            <h2 id="faq-title" class="text-[16px] font-semibold text-primary-500">FAQ Artikel</h2>
            <p class="mt-1 text-[11px] text-text-tertiary">Opsional. Tambahkan pertanyaan dan jawaban khusus artikel ini.</p>
          </header>
          <fieldset :disabled="faqBusy" class="min-w-0 space-y-4 px-4 py-4 sm:px-6">
            <div v-if="faqState === 'unknown'" class="space-y-2 text-xs text-text-secondary">
              <p>{{ faqLoading ? 'Memuat FAQ artikel asal…' : 'FAQ artikel asal belum diketahui. Simpan draft untuk mempertahankannya, atau pilih pengganti sebelum menerbitkan.' }}</p>
              <div class="flex flex-wrap gap-2">
                <button v-if="draft?.articleId && draftPayload?.slug" type="button" :disabled="faqLoading" class="faq-button" @click="faq.loadLive">Muat FAQ asal</button>
                <button type="button" class="faq-button" @click="toggleFaq(true)">Buat FAQ pengganti</button>
                <button type="button" class="faq-button" @click="toggleFaq(false)">Tetapkan tanpa FAQ</button>
              </div>
            </div>
            <label v-else class="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-text-secondary">
              <input type="checkbox" class="size-4 accent-primary-500" :checked="faqState === 'enabled'" @change="toggleFaq(($event.target as HTMLInputElement).checked)">
              Tampilkan FAQ
            </label>
            <p v-if="faqErrors.faq" role="alert" class="text-xs wrap-anywhere text-error-700">{{ faqErrors.faq }}</p>
            <div v-if="faqState === 'enabled'" class="min-w-0 space-y-4">
              <div>
                <label for="faq-subtitle" :class="labelClass">Subjudul FAQ (maks. 180 karakter)</label>
                <input id="faq-subtitle" v-model="faqContent.subtitle" type="text" :class="[inputClass, 'min-h-11 min-w-0']" :aria-invalid="!!faqErrors.subtitle" :aria-describedby="faqErrors.subtitle ? 'faq-subtitle-error' : undefined">
                <p v-if="faqErrors.subtitle" id="faq-subtitle-error" class="mt-1 text-xs wrap-anywhere text-error-700">{{ faqErrors.subtitle }}</p>
              </div>
              <div>
                <label for="faq-description" :class="labelClass">Deskripsi FAQ (opsional, maks. 1.000 karakter)</label>
                <textarea id="faq-description" v-model="faqContent.description" rows="3" :class="[inputClass, 'min-w-0 resize-y']" :aria-invalid="!!faqErrors.description" :aria-describedby="faqErrors.description ? 'faq-description-error' : undefined" />
                <p v-if="faqErrors.description" id="faq-description-error" class="mt-1 text-xs wrap-anywhere text-error-700">{{ faqErrors.description }}</p>
              </div>
              <ol class="min-w-0 space-y-3">
                <li v-for="(item, index) in faqContent.items" :key="item.uiKey" class="min-w-0 space-y-3 rounded-lg border border-border-200 p-3 sm:p-4">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-xs font-semibold text-text-secondary">Pertanyaan {{ index + 1 }}</h3>
                    <div class="flex flex-wrap gap-1">
                      <button type="button" class="faq-button" :aria-label="`Naikkan pertanyaan ${index + 1}`" :disabled="index === 0" @click="moveFaq(index, -1)">Naik</button>
                      <button type="button" class="faq-button" :aria-label="`Turunkan pertanyaan ${index + 1}`" :disabled="index === faqContent.items.length - 1" @click="moveFaq(index, 1)">Turun</button>
                      <button type="button" class="faq-button text-error-700" :aria-label="`Hapus pertanyaan ${index + 1}`" @click="removeFaq(index)">Hapus</button>
                    </div>
                  </div>
                  <div>
                    <label :for="`faq-${item.uiKey}-question`" :class="labelClass">Pertanyaan (maks. 300 karakter)</label>
                    <input :id="`faq-${item.uiKey}-question`" v-model="item.question" type="text" :class="[inputClass, 'min-h-11 min-w-0']" :aria-invalid="!!faqErrors[`${item.uiKey}.question`]" :aria-describedby="faqErrors[`${item.uiKey}.question`] ? `faq-${item.uiKey}-question-error` : undefined">
                    <p v-if="faqErrors[`${item.uiKey}.question`]" :id="`faq-${item.uiKey}-question-error`" class="mt-1 text-xs wrap-anywhere text-error-700">{{ faqErrors[`${item.uiKey}.question`] }}</p>
                  </div>
                  <CmsArticleFaqAnswerEditor :id="`faq-${item.uiKey}-answer`" v-model="item.answerHtml" :disabled="faqBusy" :error="faqErrors[`${item.uiKey}.answerHtml`]" />
                </li>
              </ol>
              <div tabindex="-1" :aria-invalid="!!faqErrors.items" :aria-describedby="faqErrors.items ? 'faq-items-error' : undefined" class="flex flex-wrap items-center gap-2">
                  <button id="faq-add" type="button" class="faq-button text-primary-600" :disabled="faqContent.items.length >= faqLimits.items" @click="addFaq">Tambah pertanyaan</button>
                <span class="text-xs text-text-tertiary">{{ faqContent.items.length }} / {{ faqLimits.items }}</span>
              </div>
              <p v-if="faqErrors.items" id="faq-items-error" class="text-xs wrap-anywhere text-error-700">{{ faqErrors.items }}</p>
            </div>
          </fieldset>
        </section>
      </div>

      <div class="min-w-0 space-y-4">
        <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="publication-title">
          <h2 id="publication-title" class="border-b border-border-200 px-5 py-5 text-[16px] font-semibold text-primary-500">Publikasi</h2>
          <dl class="space-y-3 px-5 py-5 text-[11px]">
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Status</dt><dd class="text-right font-medium text-text-secondary">{{ currentSchedule ? 'Terjadwal' : publicationTime ? 'Terbit' : 'Belum diterbitkan' }}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Penulis</dt><dd class="text-right font-medium text-text-secondary">{{ user ? [user.firstName, user.lastName].filter(Boolean).join(' ') : 'Dari akun CMS' }}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">{{ currentSchedule ? 'Waktu tayang' : 'Tanggal terbit' }}</dt><dd class="text-right font-medium text-text-secondary"><time v-if="publicationTime" :datetime="publicationTime">{{ formatArticleSchedule(publicationTime) }}</time><template v-else>Setelah dipublikasikan</template></dd></div>
            <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Visibilitas</dt><dd class="text-right font-medium text-text-secondary">{{ publicationTime && !currentSchedule ? 'Publik' : 'Publik saat terbit' }}</dd></div>
          </dl>
        </section>

        <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="grouping-title">
          <h2 id="grouping-title" class="border-b border-border-200 px-5 py-5 text-[16px] font-semibold text-primary-500">Pengelompokan</h2>
          <div class="space-y-5 px-5 py-5">
            <p v-if="optionsError" role="alert" class="rounded-lg border border-error-600 bg-primary-50 px-3 py-2 text-[11px] text-error-700">
              Kategori, tag, atau banner belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.
            </p>
            <div>
              <label for="article-category" :class="labelClass">Kategori <span class="text-primary-500">*</span></label>
              <select id="article-category" v-model="categoryId" :disabled="isLoadingOptions" :class="[inputClass, 'min-h-10 disabled:cursor-wait disabled:text-text-disable']" :aria-invalid="!!errors.category">
                <option value="" disabled>{{ isLoadingOptions ? 'Memuat kategori...' : 'Pilih kategori' }}</option>
                <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
              </select>
              <button type="button" class="mt-2 min-h-8 text-[11px] font-medium text-primary-500 hover:underline focus-visible:outline-2 focus-visible:outline-primary-500" @click="addingCategory = !addingCategory">+ Tambah kategori</button>
              <div v-if="addingCategory" class="flex gap-2">
                <input v-model="newCategory" type="text" maxlength="100" aria-label="Nama kategori baru" placeholder="Nama kategori" :class="[inputClass, '!mt-0 min-w-0 flex-1']" @keydown.enter.prevent="addCategory">
                <button type="button" :disabled="isCreatingCategory" class="min-h-10 rounded-lg border border-primary-200 px-3 text-[11px] text-primary-500 disabled:cursor-wait disabled:opacity-60" @click="addCategory">{{ isCreatingCategory ? 'Menyimpan...' : 'Tambah' }}</button>
              </div>
              <p v-if="categoryError" class="mt-1 text-[11px] text-error-600">Kategori gagal ditambahkan. Periksa nama lalu coba kembali.</p>
              <p v-if="errors.category" class="mt-1 text-[11px] text-error-600">{{ errors.category }}</p>
            </div>
            <div>
              <label for="article-tag" :class="labelClass">Tag artikel</label>
              <select id="article-tag" v-model="tagToAdd" :disabled="isLoadingOptions" :class="[inputClass, 'min-h-10 disabled:cursor-wait disabled:text-text-disable']" @change="selectTag">
                <option value="">{{ isLoadingOptions ? 'Memuat tag...' : 'Pilih tag untuk ditambahkan' }}</option>
                <option v-for="tag in availableTags.filter(item => !selectedTagIds.includes(item.id))" :key="tag.id" :value="tag.id">{{ tag.name }}</option>
              </select>
              <div v-if="selectedTags.length" class="mt-2 flex flex-wrap gap-1.5">
                <span v-for="tag in selectedTags" :key="tag.id" class="inline-flex min-h-8 items-center gap-1 rounded border border-border-200 bg-bg-100 px-2 text-[10px] text-text-tertiary">
                  {{ tag.name }}
                  <button type="button" :aria-label="`Hapus tag ${tag.name}`" class="flex size-6 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-primary-500" @click="removeTag(tag.id)">×</button>
                </span>
              </div>
              <button type="button" class="mt-2 min-h-8 rounded border border-primary-200 px-2 text-[11px] text-primary-500 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-primary-500" @click="addingTag = !addingTag">+ Tambah tag</button>
              <div v-if="addingTag" class="mt-2 flex gap-2">
                <input v-model="newTag" type="text" maxlength="100" aria-label="Nama tag baru" placeholder="Nama tag" :class="[inputClass, '!mt-0 min-w-0 flex-1']" @keydown.enter.prevent="addTag">
                <button type="button" :disabled="isCreatingTag" class="min-h-10 rounded-lg border border-primary-200 px-3 text-[11px] text-primary-500 disabled:cursor-wait disabled:opacity-60" @click="addTag">{{ isCreatingTag ? 'Menyimpan...' : 'Tambah' }}</button>
              </div>
              <p v-if="tagError" class="mt-1 text-[11px] text-error-600">Tag gagal ditambahkan. Periksa nama lalu coba kembali.</p>
            </div>
            <div>
              <label for="article-banner" :class="labelClass">Banner CTA</label>
              <select id="article-banner" v-model="bannerId" :disabled="isLoadingOptions" :class="[inputClass, 'min-h-10 disabled:cursor-wait disabled:text-text-disable']">
                <option value="">Gunakan banner default</option>
                <option v-for="banner in banners" :key="banner.id" :value="banner.id">{{ banner.title }}{{ banner.isDefault ? ' (Default)' : '' }}</option>
              </select>
              <button type="button" class="mt-2 min-h-8 text-[11px] font-medium text-primary-500 hover:underline focus-visible:outline-2 focus-visible:outline-primary-500" @click="openBannerDialog">+ Tambah banner</button>
            </div>
            <p class="text-[10px] leading-relaxed text-text-disable">Kategori, tag, dan banner baru langsung disimpan ke API.</p>
          </div>
        </section>

        <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="key-points-title">
          <div class="border-b border-border-200 px-5 py-5">
            <h2 id="key-points-title" class="text-[16px] font-semibold text-primary-500">Poin utama</h2>
            <p class="mt-1 text-[11px] text-text-disable">Tampil sebagai Key Points</p>
          </div>
          <div class="space-y-4 px-5 py-5">
            <div v-for="(point, index) in keyPoints" :key="point.id">
              <div class="flex items-center justify-between">
                <label :for="`key-point-${point.id}`" :class="labelClass">Poin {{ index + 1 }}</label>
                <button v-if="keyPoints.length > 1" type="button" :aria-label="`Hapus poin ${index + 1}`" class="min-h-8 text-[11px] text-text-disable hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-primary-500" @click="removeKeyPoint(point.id)">Hapus</button>
              </div>
              <input :id="`key-point-${point.id}`" v-model="point.value" type="text" maxlength="500" :placeholder="`Tulis poin ${index + 1}...`" :class="inputClass">
            </div>
            <button type="button" class="min-h-9 text-[11px] font-medium text-primary-500 hover:underline focus-visible:outline-2 focus-visible:outline-primary-500" @click="addKeyPoint">+ Tambah poin</button>
            <p v-if="errors.keyPoints" class="text-[11px] text-error-600">{{ errors.keyPoints }}</p>
          </div>
        </section>

        <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="article-seo-title-heading">
          <h2 id="article-seo-title-heading" class="border-b border-border-200 px-5 py-5 text-[16px] font-semibold text-primary-500">SEO</h2>
          <div class="space-y-4 px-5 py-5">
            <p class="text-[11px] leading-relaxed text-text-disable">Optional metadata for search results. Leave blank to use the article title and summary.</p>
            <div>
              <label for="article-seo-title" :class="labelClass">SEO Title</label>
              <input id="article-seo-title" v-model="seoTitle" type="text" maxlength="180" placeholder="Article title" :class="inputClass" :aria-invalid="!!errors.seoTitle" :aria-describedby="errors.seoTitle ? 'article-seo-title-error' : undefined">
              <p v-if="errors.seoTitle" id="article-seo-title-error" class="mt-1 text-[11px] text-error-600">{{ errors.seoTitle }}</p>
            </div>
            <div>
              <label for="article-seo-description" :class="labelClass">SEO Description</label>
              <textarea id="article-seo-description" v-model="seoDescription" rows="3" maxlength="320" placeholder="Article summary" :class="[inputClass, 'resize-y']" :aria-invalid="!!errors.seoDescription" :aria-describedby="errors.seoDescription ? 'article-seo-description-error' : undefined" />
              <p v-if="errors.seoDescription" id="article-seo-description-error" class="mt-1 text-[11px] text-error-600">{{ errors.seoDescription }}</p>
            </div>
            <div>
              <label for="article-seo-keywords" :class="labelClass">SEO Keywords</label>
              <textarea id="article-seo-keywords" v-model="seoKeywordsInput" rows="2" placeholder="cargo manifest, export documents" :class="[inputClass, 'resize-y']" :aria-invalid="!!errors.seoKeywords" :aria-describedby="errors.seoKeywords ? 'article-seo-keywords-help article-seo-keywords-error' : 'article-seo-keywords-help'" />
              <p id="article-seo-keywords-help" class="mt-1 text-[10px] text-text-disable">Separate keywords with commas. Up to 20 keywords, 100 characters each. Separate from article tags.</p>
              <p v-if="errors.seoKeywords" id="article-seo-keywords-error" class="mt-1 text-[11px] text-error-600">{{ errors.seoKeywords }}</p>
            </div>
          </div>
        </section>
      </div>
    </div>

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
      class="m-auto max-h-[90vh] w-[min(92vw,520px)] overflow-y-auto rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40"
      @cancel.prevent="closeBannerDialog"
    >
      <form class="p-5 sm:p-6" @submit.prevent="addBanner">
        <h2 id="banner-dialog-title" class="text-lg font-semibold text-primary-500">Tambah banner CTA</h2>
        <p class="mt-1 text-[11px] text-text-disable">WhatsApp dan email tetap menggunakan konfigurasi frontend.</p>

        <label for="banner-title" :class="[labelClass, 'mt-5']">Judul banner <span class="text-primary-500">*</span></label>
        <input id="banner-title" v-model="bannerTitle" type="text" maxlength="180" placeholder="Konsultasikan kebutuhan impor Anda" :class="inputClass" :aria-invalid="!!bannerErrors.title">
        <p v-if="bannerErrors.title" class="mt-1 text-[11px] text-error-600">{{ bannerErrors.title }}</p>

        <label for="banner-description" :class="[labelClass, 'mt-4']">Deskripsi <span class="text-primary-500">*</span></label>
        <textarea id="banner-description" v-model="bannerDescription" rows="3" maxlength="1000" placeholder="Deskripsi singkat banner" :class="[inputClass, 'resize-y']" :aria-invalid="!!bannerErrors.description" />
        <p v-if="bannerErrors.description" class="mt-1 text-[11px] text-error-600">{{ bannerErrors.description }}</p>

        <p :class="[labelClass, 'mt-4']">Gambar banner <span class="text-primary-500">*</span></p>
        <input ref="bannerInput" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="handleBannerImage">
        <div class="mt-2 flex items-center gap-3 rounded-lg border border-dashed border-border-300 p-3">
          <img v-if="bannerPreview" :src="bannerPreview" alt="Pratinjau banner" class="h-20 w-28 rounded object-contain">
          <div v-else class="flex h-20 w-28 items-center justify-center rounded bg-bg-100 text-[10px] text-text-disable">JPG / PNG / WebP</div>
          <div class="min-w-0 flex-1 text-[11px]">
            <p class="truncate text-text-secondary">{{ bannerFile?.name || 'Belum ada gambar' }}</p>
            <button type="button" class="mt-1 min-h-8 font-medium text-primary-500 hover:underline" @click="bannerInput?.click()">{{ bannerFile ? 'Ganti gambar' : 'Pilih gambar' }}</button>
          </div>
        </div>
        <p v-if="bannerErrors.image" class="mt-1 text-[11px] text-error-600">{{ bannerErrors.image }}</p>
        <p v-if="bannerError" class="mt-3 text-[11px] text-error-600">Banner gagal dibuat. Periksa isian dan gambar lalu coba lagi.</p>

        <div class="mt-6 flex justify-end gap-2">
          <button type="button" :disabled="isCreatingBanner" class="min-h-10 rounded-lg border border-border-200 px-4 text-[12px] text-text-secondary disabled:opacity-60" @click="closeBannerDialog">Batal</button>
          <button type="submit" :disabled="isCreatingBanner" class="min-h-10 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white disabled:cursor-wait disabled:opacity-60">{{ isCreatingBanner ? 'Mengunggah...' : 'Simpan banner' }}</button>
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
    <button
      v-if="!publishResult"
      type="submit"
      :disabled="isPublishing || publicationUncertain || saveState === 'saving' || saveState === 'conflict' || liveRevisionConflict"
      :title="submitLabel"
      :aria-label="submitLabel"
      :class="isRevision || currentSchedule || (canSchedule && publicationMode !== 'now') ? 'h-14 gap-2 px-5 text-[12px] font-semibold' : 'size-14'"
      class="fixed right-6 bottom-6 z-30 flex items-center justify-center rounded-full bg-primary-500 text-white shadow-lg transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <Send :size="22" :stroke-width="1.9" aria-hidden="true" />
      <span v-if="isRevision || currentSchedule || (canSchedule && publicationMode !== 'now')">{{ submitLabel }}</span>
    </button>
  </form>
</template>

<style scoped>
.faq-button {
  min-height: 44px;
  min-width: 44px;
  padding-inline: 0.625rem;
  border: 1px solid var(--color-border-200);
  border-radius: 0.375rem;
  background: var(--color-bg-0);
  font-size: 0.75rem;
}
.faq-button:disabled { opacity: 0.5; }
.faq-button:focus-visible { outline: 2px solid var(--color-primary-500); }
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
