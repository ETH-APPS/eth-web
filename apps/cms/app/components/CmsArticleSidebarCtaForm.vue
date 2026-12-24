<script setup lang="ts">
import { Trash2 } from 'lucide-vue-next'
import { sidebarCtaImageTypes } from '~/utils/article-sidebar-cta'

const {
  baseline, reviewed, reviewRequired, checking, busy, dirty, message, reviewError, errors,
  accessDenied, loadError, loading, reload, canSave, imageAlt, linkUrl,
  file, objectUrl, chooseImage, clearFile, reviewSaved, resolveReview, save,
} = useArticleSidebarCta()
const auth = useAuth()
const form = useTemplateRef<HTMLFormElement>('ctaForm')
const reviewHeading = useTemplateRef<HTMLElement>('reviewHeading')
const imageInput = useTemplateRef<HTMLInputElement>('imageInput')
const imagePicker = useTemplateRef<HTMLButtonElement>('imagePicker')
const preview = computed(() => objectUrl.value || baseline.value?.image?.url)
const linkError = computed(() => errors.linkUrl || errors.openInNewTab)
const timestamp = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const control = 'min-h-11 w-full min-w-0 rounded-lg border border-border-200 bg-bg-0 px-3 text-sm text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60'
const button = 'inline-flex min-h-11 min-w-11 max-w-full items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60'
const secondary = `${button} border border-border-200 text-text-secondary enabled:hover:bg-primary-50`

function cancelReplacement() {
  clearFile()
  imagePicker.value?.focus()
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value && !busy.value) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnBeforeUnload))
onBeforeRouteLeave(() => !busy.value && (!dirty.value || window.confirm('Tinggalkan halaman dan buang perubahan CTA sidebar yang belum disimpan?')))

async function submit() {
  await save()
  await nextTick()
  if (reviewRequired.value) reviewHeading.value?.focus()
  else form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

async function resolve(keepInput: boolean) {
  resolveReview(keepInput)
  if (!reviewRequired.value) {
    await nextTick()
    form.value?.querySelector<HTMLElement>('#sidebar-image-alt')?.focus()
  }
}
</script>

<template>
  <section v-if="!baseline" class="max-w-4xl rounded-xl border border-border-200 p-4 sm:p-6" aria-label="Status pengaturan CTA sidebar">
    <p v-if="loading" role="status" class="text-sm text-text-tertiary">Memuat pengaturan CTA sidebar…</p>
    <template v-else-if="loadError">
      <p role="alert" class="text-sm text-error-700">{{ loadError }}</p>
      <button type="button" :class="secondary" class="mt-3" @click="reload()">Muat ulang pengaturan</button>
    </template>
  </section>

  <form v-else ref="ctaForm" class="max-w-5xl space-y-5" novalidate @submit.prevent="submit">
    <div class="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <section class="min-w-0 rounded-xl border border-border-200 p-4 sm:p-6" aria-labelledby="sidebar-preview-heading">
        <h2 id="sidebar-preview-heading" class="text-base font-semibold text-text-secondary">Pratinjau sidebar</h2>
        <p class="mt-1 text-xs leading-5 text-text-tertiary">
          {{ file ? 'Gambar pengganti lokal · belum diunggah' : baseline.image ? 'Gambar tersimpan' : 'Belum dikonfigurasi' }}
        </p>
        <div class="mt-4 rounded-lg bg-bg-100 p-3">
          <img v-if="preview" :key="preview" :src="preview" :alt="imageAlt.trim()" :width="file ? undefined : baseline.image?.width" :height="file ? undefined : baseline.image?.height" class="block h-auto w-full max-w-64">
          <p v-else class="py-4 text-sm text-text-tertiary">Pilih gambar untuk melihat pratinjau.</p>
        </div>
        <p v-if="linkUrl.trim()" class="mt-3 wrap-anywhere text-xs leading-5 text-text-tertiary">Tujuan: {{ linkUrl.trim() }}</p>
        <details v-if="file && baseline.image" class="mt-3 text-sm text-text-secondary">
          <summary class="min-h-11 cursor-pointer py-3 focus-visible:outline-2 focus-visible:outline-primary-500">Lihat gambar tersimpan</summary>
          <img :src="baseline.image.url" :alt="baseline.imageAlt ?? ''" :width="baseline.image.width" :height="baseline.image.height" class="h-auto w-full max-w-64">
        </details>
        <p class="mt-4 text-xs leading-5 text-text-tertiary">
          Versi {{ baseline.version }}<template v-if="baseline.version > 0"> · Terakhir diubah <time :datetime="baseline.updatedAt">{{ timestamp.format(new Date(baseline.updatedAt)) }} WIB</time></template>
        </p>
      </section>

      <fieldset class="min-w-0 space-y-4 rounded-xl border border-border-200 p-4 sm:p-6" :disabled="busy">
        <legend class="sr-only">Pengaturan gambar dan link</legend>
        <h2 class="text-base font-semibold text-text-secondary">Gambar dan link tujuan</h2>
        <div>
          <p id="sidebar-image-label" class="text-sm font-medium text-text-secondary">Gambar CTA</p>
          <p id="sidebar-image-help" class="mt-1 text-xs leading-5 text-text-tertiary">JPEG, PNG, atau WebP, maksimal 5 MiB. {{ baseline.image ? 'Kosongkan pilihan file untuk mempertahankan gambar.' : 'Wajib untuk penyimpanan pertama.' }}</p>
          <input id="sidebar-image" ref="imageInput" type="file" hidden :accept="sidebarCtaImageTypes.join(',')" @change="chooseImage">
          <div class="mt-2 flex min-w-0 items-center gap-2 rounded-lg border border-border-200 p-1">
            <button id="sidebar-image-picker" ref="imagePicker" type="button" class="cms-file-picker-trigger" aria-labelledby="sidebar-image-label sidebar-image-picker" :aria-invalid="Boolean(errors.image)" :aria-describedby="errors.image ? 'sidebar-image-help sidebar-filename sidebar-image-error' : 'sidebar-image-help sidebar-filename'" @click="imageInput?.click()">
              <span class="cms-file-picker-label">Pilih file</span>
            </button>
            <span id="sidebar-filename" class="min-w-0 flex-1 truncate text-xs text-text-tertiary" :title="file?.name" role="status">{{ file?.name ?? 'Belum ada file' }}</span>
            <button v-if="file" id="sidebar-image-cancel" type="button" aria-label="Batalkan penggantian gambar" title="Batalkan penggantian gambar" class="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-error-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 enabled:hover:bg-bg-100 disabled:opacity-60" @click="cancelReplacement">
              <Trash2 :size="18" aria-hidden="true" />
            </button>
          </div>
          <p v-if="errors.image" id="sidebar-image-error" role="alert" class="mt-1 text-xs text-error-700">{{ errors.image }}</p>
        </div>
        <div>
          <label for="sidebar-image-alt" class="text-sm font-medium text-text-secondary">Teks alternatif gambar</label>
          <input id="sidebar-image-alt" v-model="imageAlt" :class="control" class="mt-2" required :aria-invalid="Boolean(errors.imageAlt)" :aria-describedby="errors.imageAlt ? 'sidebar-alt-help sidebar-alt-error' : 'sidebar-alt-help'">
          <p id="sidebar-alt-help" class="mt-1 text-xs leading-5 text-text-tertiary">Deskripsikan isi gambar, maksimal 300 karakter.</p>
          <p v-if="errors.imageAlt" id="sidebar-alt-error" role="alert" class="mt-1 text-xs text-error-700">{{ errors.imageAlt }}</p>
        </div>
        <div>
          <label for="sidebar-link" class="text-sm font-medium text-text-secondary">Link tujuan (opsional)</label>
          <input id="sidebar-link" v-model="linkUrl" :class="control" class="mt-2" inputmode="url" autocomplete="off" placeholder="/layanan atau https://…" :aria-invalid="Boolean(linkError)" :aria-describedby="linkError ? 'sidebar-link-help sidebar-link-error' : 'sidebar-link-help'">
          <p id="sidebar-link-help" class="mt-1 text-xs leading-5 text-text-tertiary">Kosongkan untuk menampilkan gambar tanpa link.</p>
          <p v-if="linkError" id="sidebar-link-error" role="alert" class="mt-1 text-xs text-error-700">{{ linkError }}</p>
        </div>
      </fieldset>
    </div>

    <div v-if="message || loadError" class="rounded-xl border border-border-200 p-4 text-sm leading-6 text-text-secondary" role="status">
      <p v-if="message">{{ message }}</p>
      <p v-if="loadError && !checking">{{ loadError }}</p>
      <p v-if="errors.version">{{ errors.version }}</p>
    </div>
    <section v-if="reviewRequired" class="min-w-0 space-y-3 rounded-xl border border-border-200 p-4 sm:p-6" aria-labelledby="sidebar-review-heading">
      <h2 id="sidebar-review-heading" ref="reviewHeading" tabindex="-1" class="font-semibold text-text-secondary">Tinjau pengaturan server</h2>
      <p class="text-sm leading-6 text-text-tertiary">Isian dan file lokal tetap di halaman ini. Membaca server tidak menyimpan ulang perubahan.</p>
      <p v-if="reviewError" role="alert" class="text-sm text-error-700">{{ reviewError }}</p>
      <button type="button" :class="secondary" :disabled="checking" @click="reviewSaved">{{ checking ? 'Memeriksa…' : 'Periksa pengaturan tersimpan' }}</button>
      <div v-if="reviewed" id="sidebar-server-review" class="space-y-2 rounded-lg bg-bg-100 p-3 text-sm text-text-secondary">
        <p class="font-semibold">Versi server {{ reviewed.version }}</p>
        <img v-if="reviewed.image" :src="reviewed.image.url" :alt="reviewed.imageAlt ?? ''" :width="reviewed.image.width" :height="reviewed.image.height" class="h-auto w-full max-w-40">
        <p v-else>Belum dikonfigurasi</p>
        <p v-if="reviewed.imageAlt" class="wrap-anywhere">Alt: {{ reviewed.imageAlt }}</p>
        <p v-if="reviewed.linkUrl" class="wrap-anywhere">Tujuan: {{ reviewed.linkUrl }}</p>
        <p v-else>Tanpa link</p>
        <div class="flex flex-wrap gap-2 pt-1">
          <button type="button" :class="secondary" @click="resolve(false)">Pakai versi server</button>
          <button type="button" :class="secondary" @click="resolve(true)">Pertahankan isian saya</button>
        </div>
      </div>
    </section>
    <button type="submit" :class="button" class="w-full bg-primary-500 text-white enabled:hover:bg-primary-600 sm:w-auto" :disabled="!canSave">{{ busy ? 'Menyimpan…' : 'Simpan perubahan' }}</button>
  </form>

  <button v-if="accessDenied" type="button" :disabled="auth.isLoggingOut.value" :class="secondary" @click="auth.logout">Masuk kembali</button>
</template>