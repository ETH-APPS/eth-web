<script setup lang="ts">
import { toast } from 'vue-sonner'
import type { CmsGuide, GuideAuthorOption, GuideContent } from '#shared/types/import-guide'
import { inputClass, labelClass } from '~/constants/article-form'
import { getImportGuide, getImportGuideAuthors, saveImportGuide } from '~/services/api/import-guide'
import { cmsAccessError, cmsApiFailure } from '~/utils/api-error'
import { formatArticleSchedule } from '~/utils/article-schedule'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Edit panduan | ETH Cargo CMS' })

const { $api } = useNuxtApp()
const publicUrl = useRuntimeConfig().public.guidePublicUrl
const slug = 'cara-import-barang-dari-china'
const { items: tags, loadError: tagLoadError, isLoading: tagsLoading, create, isCreating, createError } = useArticleTaxonomy('tags')
const faq = useArticleFaq(undefined, undefined, { defaultTitle: 'FAQ' })
const state = ref<CmsGuide>()
const form = ref<Omit<GuideContent, 'faq' | 'keyPoints' | 'seoKeywords'>>()
const keyPoints = ref<{ id: number; value: string }[]>([])
const seoKeywordsInput = ref('')
const authors = ref<GuideAuthorOption[]>([])
const authorsLoading = ref(true)
const authorsError = ref('')
const loading = ref(true)
const saving = ref(false)
const reviewing = ref(false)
const conflict = ref(false)
const latest = ref<CmsGuide>()
const overwritePending = ref(false)
const saved = ref(false)
const notice = ref('')
const errors = ref<Record<string, string>>({})
const initial = ref('')
const signature = computed(() => JSON.stringify([
  form.value, keyPoints.value.map(point => point.value), seoKeywordsInput.value, faq.state.value,
  faq.state.value === 'enabled' ? [faq.content.title, faq.content.subtitle, faq.content.description,
    faq.content.items.map(({ question, answerHtml }) => [question, answerHtml])] : null,
]))
const dirty = computed(() => !!form.value && signature.value !== initial.value)
const saveDisabled = computed(() => saving.value || conflict.value)
const selectedAuthor = computed(() => authors.value.find(author => author.id === form.value?.authorId))

async function loadAuthors() {
  authorsLoading.value = true
  authorsError.value = ''
  try { authors.value = await getImportGuideAuthors($api) }
  catch (error) { authorsError.value = cmsAccessError(cmsApiFailure(error).status) || 'Daftar penulis tidak dapat dimuat.' }
  finally { authorsLoading.value = false }
}

function apply(data: CmsGuide) {
  state.value = data
  // A legacy draft must never be the source of the live edit form.
  const content = data.published
  form.value = {
    eyebrow: content?.eyebrow ?? '', title: content?.title ?? '', intro: content?.intro ?? '',
    bodyHtml: content?.bodyHtml ?? '', tagIds: [...(content?.tagIds ?? [])], seoTitle: content?.seoTitle ?? '',
    seoDescription: content?.seoDescription ?? '', authorId: content?.authorId ?? null,
  }
  keyPoints.value = (content?.keyPoints.length ? content.keyPoints : ['', '', '']).map((value, index) => ({ id: index + 1, value }))
  seoKeywordsInput.value = content?.seoKeywords.join(', ') ?? ''
  faq.fill(content?.faq ?? null)
  initial.value = signature.value
  conflict.value = false
  latest.value = undefined
  overwritePending.value = false
}

async function load() {
  loading.value = true
  notice.value = ''
  try { apply(await getImportGuide($api)) }
  catch (error) { notice.value = cmsAccessError(cmsApiFailure(error).status) || 'Panduan tidak dapat dimuat.' }
  finally { loading.value = false }
}

async function reviewServer() {
  if (!conflict.value || reviewing.value) return
  reviewing.value = true
  try { latest.value = await getImportGuide($api) }
  catch (error) { toast.error(cmsAccessError(cmsApiFailure(error).status) || 'Versi server tidak dapat dimuat. Isian Anda tetap utuh.') }
  finally { reviewing.value = false }
}

function keepEdits() {
  if (!latest.value || reviewing.value) return
  state.value = latest.value
  latest.value = undefined
  conflict.value = false
  overwritePending.value = true
  notice.value = ''
}

function useServer() {
  if (!latest.value || reviewing.value || !window.confirm('Ganti isian Anda dengan versi publik dari server?')) return
  apply(latest.value)
  notice.value = ''
  errors.value = {}
  faq.errors.value = {}
}

function downloadLegacyDraft() {
  if (!state.value?.draft) return
  const url = URL.createObjectURL(new Blob([JSON.stringify(state.value.draft, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'draft-lama-panduan-impor.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const validationLabels: Record<string, string> = {
  REQUIRED: 'Wajib diisi.', UNSUPPORTED_HTML: 'HTML atau tautan tidak didukung.',
  INVALID_OR_DUPLICATE_ANCHOR: 'Gunakan ID anchor unik dengan huruf kecil, angka, dan tanda hubung.',
  INVALID_OR_DUPLICATE_HEADING: 'Heading harus unik dan H3 harus mengikuti H2.',
  MAX_LENGTH: 'Terlalu panjang.', INVALID_REFERENCE: 'Pilihan tidak lagi tersedia.',
}

async function saveChanges() {
  if (!state.value || !form.value || saveDisabled.value) return
  saved.value = false
  notice.value = ''
  errors.value = {}
  const validFaq = faq.validate(true)
  if (!validFaq) {
    notice.value = 'Periksa isian FAQ sebelum menyimpan.'
    toast.error(notice.value)
    return
  }
  const faqKeys = faq.content.items.map(item => item.uiKey)
  const currentFaq = faq.snapshot(true)
  const content: GuideContent = {
    ...form.value,
    keyPoints: keyPoints.value.map(point => point.value.trim()).filter(Boolean),
    seoKeywords: seoKeywordsInput.value.split(',').map(word => word.trim()).filter(Boolean),
    faq: currentFaq ? { ...currentFaq, title: faq.content.title.trim() } : null,
  }
  saving.value = true
  try {
    apply(await saveImportGuide($api, state.value.version, content))
    saved.value = true
    toast.success('Perubahan panduan tersimpan.')
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  } catch (error) {
    const { status, detail } = cmsApiFailure(error)
    const fields = Object.fromEntries(Object.entries(detail?.fields ?? {}).map(([path, codes]) => [path.replace(/^content\./, '').replace(/^(seoKeywords|keyPoints)\.\d+$/, '$1'), codes]))
    errors.value = Object.fromEntries(Object.entries(fields).map(([field, codes]) => [field, codes.map(code => validationLabels[code] ?? 'Periksa kembali nilai field ini.').join(' ')]))
    faq.applyErrors(fields, faqKeys)
    if (status === 409) {
      conflict.value = true
      latest.value = undefined
      overwritePending.value = false
      notice.value = 'Versi publik sudah berubah. Isian Anda masih utuh.'
    } else {
      notice.value = cmsAccessError(status) || (status === 400 ? 'Periksa isian yang ditandai sebelum menyimpan.' : 'Penyimpanan tidak dapat diverifikasi. Periksa versi publik sebelum mencoba lagi.')
    }
    toast.error(notice.value)
    if (status === 409 || !Object.keys(fields).some(field => field.startsWith('faq')))
      window.scrollTo({ top: 0, behavior: 'instant' })
  } finally { saving.value = false }
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value && !saving.value) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => {
  window.addEventListener('beforeunload', warnBeforeUnload)
  void load()
  void loadAuthors()
})
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnBeforeUnload))
onBeforeRouteLeave(() => !saving.value && (!dirty.value || confirm('Tinggalkan halaman dan buang perubahan yang belum disimpan?')))
</script>

<template>
  <p v-if="loading" role="status" class="text-[12px] text-text-tertiary">Memuat panduan...</p>
  <div v-else-if="!form" class="px-5 py-12 text-center">
    <h1 class="text-[16px] font-semibold text-text-secondary">{{ notice }}</h1>
    <button type="button" class="min-h-11 text-[12px] font-medium text-primary-600 underline" @click="load">Coba lagi</button>
  </div>
  <CmsArticleFormLayout v-else id="import-guide-form" label="PANDUAN / EDIT" title="Edit panduan" :busy="saving" @submit="saveChanges">
    <template #description>Perubahan langsung terlihat di halaman publik setelah disimpan.</template>
    <template #feedback>
      <CmsArticleFormSuccess v-if="saved && !dirty" message="Perubahan panduan tersimpan.">
        <p class="mt-1 wrap-anywhere">{{ state?.published?.title }} · /{{ slug }}</p>
      </CmsArticleFormSuccess>
      <div v-if="notice" role="alert" class="mb-5 rounded-lg border border-error-600 bg-primary-50 px-4 py-3 text-[12px] text-error-700">
        <p id="guide-save-notice">{{ notice }}</p>
        <template v-if="conflict">
          <button type="button" :disabled="reviewing" class="inline-flex min-h-11 items-center font-semibold underline" @click="reviewServer">{{ reviewing ? 'Memuat versi server…' : 'Tinjau versi server' }}</button>
          <div v-if="latest" class="space-y-2 border-t border-border-200 pt-3 wrap-anywhere">
            <p>Versi publik server {{ latest.version }}: <strong>{{ latest.published?.title ?? 'Belum terbit' }}</strong></p>
            <a v-if="latest.published" :href="publicUrl" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 items-center font-semibold underline">Buka versi publik terbaru (tab baru)</a>
            <p>Bandingkan dengan isian Anda. Jika dipertahankan, klik Simpan perubahan untuk mengganti versi publik yang ditinjau. Tidak ada perubahan otomatis.</p>
            <div class="flex flex-wrap gap-x-4">
              <button type="button" class="min-h-11 font-semibold underline" @click="keepEdits">Pertahankan isian saya</button>
              <button type="button" class="min-h-11 font-semibold underline" @click="useServer">Muat isian versi server</button>
            </div>
          </div>
        </template>
      </div>
      <p v-if="overwritePending" role="status" class="mb-5 rounded-lg border border-warning-400 bg-[#fffbeb] px-4 py-3 text-[12px] text-warning-700">Isian Anda dipertahankan. Simpan perubahan akan mengganti versi publik server yang sudah ditinjau.</p>
      <div v-if="state?.draft" class="mb-5 rounded-lg border border-warning-400 bg-[#fffbeb] px-4 py-3 text-[12px] text-warning-700">
        <p>Draft lama tetap tersimpan. Form ini membuka versi publik; menyimpan perubahan tidak menerbitkan atau menghapus draft lama.</p>
        <button type="button" class="min-h-11 font-semibold underline" @click="downloadLegacyDraft">Unduh draft lama (JSON)</button>
      </div>
    </template>

    <template #main>
      <CmsArticleFormPanel heading-id="guide-information-title" title="Informasi panduan" description="Informasi utama yang muncul di halaman panduan" wide>
        <div>
          <label for="guide-title" :class="labelClass">Judul panduan <span class="text-primary-500">*</span></label>
          <input id="guide-title" v-model="form.title" type="text" maxlength="180" autocomplete="off" :class="inputClass" :aria-invalid="!!errors.title" :aria-describedby="errors.title ? 'guide-title-error' : undefined">
          <p v-if="errors.title" id="guide-title-error" class="mt-1 text-[11px] text-error-600">{{ errors.title }}</p>
        </div>
        <div>
          <label for="guide-slug" :class="labelClass">Slug URL</label>
          <input id="guide-slug" :value="slug" type="text" readonly :class="inputClass" aria-describedby="guide-slug-help">
          <p id="guide-slug-help" class="mt-1 text-[11px] text-text-tertiary">Slug panduan tidak dapat diubah.</p>
          <a :href="publicUrl" target="_blank" rel="noopener noreferrer" class="mt-1 inline-flex min-h-11 items-center break-all text-[10px] text-primary-600 underline">{{ publicUrl }}</a>
        </div>
        <div>
          <label for="guide-summary" :class="labelClass">Ringkasan panduan <span class="text-primary-500">*</span></label>
          <textarea id="guide-summary" v-model="form.intro" rows="2" maxlength="2000" :class="[inputClass, 'min-h-[60px] resize-y']" :aria-invalid="!!errors.intro" :aria-describedby="errors.intro ? 'guide-summary-error' : undefined" />
          <p v-if="errors.intro" id="guide-summary-error" class="mt-1 text-[11px] text-error-600">{{ errors.intro }}</p>
        </div>
        <div>
          <label for="guide-eyebrow" :class="labelClass">Label di atas judul <span class="text-primary-500">*</span></label>
          <input id="guide-eyebrow" v-model="form.eyebrow" type="text" maxlength="120" :class="inputClass" :aria-invalid="!!errors.eyebrow" :aria-describedby="errors.eyebrow ? 'guide-eyebrow-error' : undefined">
          <p v-if="errors.eyebrow" id="guide-eyebrow-error" class="mt-1 text-[11px] text-error-600">{{ errors.eyebrow }}</p>
        </div>
      </CmsArticleFormPanel>
      <CmsArticleBodyField v-model="form.bodyHtml" :error="errors.bodyHtml" guide />
      <CmsArticleFaqFields :faq="faq" :busy="saving" guide />
    </template>

    <template #aside>
      <CmsArticleFormPanel heading-id="publication-title" title="Publikasi">
        <dl class="space-y-3 text-[11px]">
          <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Status</dt><dd class="text-right font-medium text-text-secondary">{{ state?.published ? 'Terbit' : 'Belum diterbitkan' }}</dd></div>
          <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Tanggal terbit</dt><dd class="text-right font-medium text-text-secondary"><time v-if="state?.published" :datetime="state.published.publishedAt">{{ formatArticleSchedule(state.published.publishedAt) }}</time><template v-else>Setelah disimpan</template></dd></div>
          <div class="flex justify-between gap-3"><dt class="text-text-tertiary">Visibilitas</dt><dd class="text-right font-medium text-text-secondary">{{ state?.published ? 'Publik' : 'Publik saat disimpan' }}</dd></div>
        </dl>
        <div>
          <label for="guide-author" :class="labelClass">Penulis</label>
          <select id="guide-author" v-model="form.authorId" :disabled="authorsLoading || !!authorsError" :class="[inputClass, 'min-h-11 disabled:cursor-wait disabled:text-text-disable']" :aria-invalid="!!errors.authorId" aria-describedby="guide-author-help">
            <option :value="null">Tanpa penulis</option>
            <option v-if="form.authorId && !selectedAuthor" :value="form.authorId" disabled>Profil tidak tersedia</option>
            <option v-for="author in authors" :key="author.id" :value="author.id">{{ author.name }} ({{ author.slug }})</option>
          </select>
          <p id="guide-author-help" class="mt-1 text-[11px]" :class="errors.authorId ? 'text-error-600' : 'text-text-tertiary'">{{ authorsLoading ? 'Memuat daftar penulis…' : authorsError || (errors.authorId ? 'Profil penulis tidak tersedia. Pilih profil lain atau tanpa penulis.' : !authors.length ? 'Belum ada profil penulis.' : '') }}</p>
          <button v-if="authorsError || errors.authorId" type="button" class="min-h-11 text-[12px] font-medium text-primary-600 underline" @click="loadAuthors">Muat ulang daftar penulis</button>
        </div>
      </CmsArticleFormPanel>
      <CmsArticleFormPanel heading-id="grouping-title" title="Pengelompokan">
        <p v-if="tagLoadError" role="alert" class="rounded-lg border border-error-600 bg-primary-50 px-3 py-2 text-[11px] text-error-700">Tag belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.</p>
        <CmsArticleTagFields v-model="form.tagIds" :available-tags="tags" :is-loading-options="tagsLoading" :is-creating-tag="isCreating" :tag-error="createError" :create-tag="create" :error="errors.tagIds" show-missing />
        <p class="text-[10px] leading-relaxed text-text-disable">Tag baru langsung disimpan ke API.</p>
      </CmsArticleFormPanel>
      <CmsArticleKeyPoints v-model="keyPoints" :max-length="600" :max-items="20" :error="errors.keyPoints" />
      <CmsArticleSeoFields v-model:title="form.seoTitle" v-model:description="form.seoDescription" v-model:keywords="seoKeywordsInput" :errors="errors" required-for-publish />
    </template>

    <CmsArticleFormSubmit :label="saving ? 'Menyimpan…' : 'Simpan perubahan'" :disabled="saveDisabled" :described-by="conflict ? 'guide-save-notice' : undefined" expanded />
  </CmsArticleFormLayout>
</template>