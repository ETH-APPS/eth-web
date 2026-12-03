<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { isAxiosError } from 'axios'
import { ChevronDown, Upload } from 'lucide-vue-next'
import type { ArticleAssetKind, CmsMediaItem, CmsMediaKind, MediaGalleryStatus } from '#shared/types/article'
import { deleteArticleAsset, listArticleAssets, updateArticleAsset, uploadArticleAsset } from '~/services/api/articles'

definePageMeta({ layout: 'dashboard' })
useSeoMeta({ title: 'Media' })

const { $api } = useNuxtApp()
const queryClient = useQueryClient()
const page = ref(1)
const kind = ref<CmsMediaKind | ''>('')
const status = ref<MediaGalleryStatus>('ACTIVE')
const labels = {
  ARTICLE_COVER: 'Cover',
  ARTICLE_BODY: 'Isi artikel',
  BANNER_ILLUSTRATION: 'Banner',
} satisfies Record<CmsMediaKind, string>
const queryKey = ['articles', 'media'] as const
const { data, isPending, isError, refetch } = useQuery({
  queryKey: computed(() => [...queryKey, page.value, kind.value, status.value] as const),
  queryFn: ({ queryKey: [, , page, kind, status] }) => listArticleAssets($api, { page, kind: kind || undefined, status }),
})

const uploadKind = ref<ArticleAssetKind>('ARTICLE_COVER')
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const uploading = ref(false)
const uploadError = ref('')
const uploadMessage = ref('')
const maxBytes = 5 * 1024 * 1024
const supportedTypes = ['image/jpeg', 'image/png', 'image/webp']
const sizeFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })
const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })
const controlClass = 'min-h-11 min-w-0 rounded-lg border border-primary-500 bg-white px-3 py-2 text-[13px] text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600'
const selectClass = 'min-h-11 w-full appearance-none rounded-lg border border-primary-500 bg-white py-2 pr-10 pl-3 text-[12px] font-normal text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600'
const chevronClass = 'pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-text-tertiary'
const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-primary-500 px-4 text-[13px] font-semibold text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:opacity-50'

const selectedAsset = shallowRef<CmsMediaItem>()
const detailDialog = useTemplateRef<HTMLDialogElement>('detailDialog')
const galleryTitle = useTemplateRef<HTMLHeadingElement>('galleryTitle')
const confirmingDelete = ref(false)
const saving = ref(false)
const galleryNotice = ref('')
const detailError = ref('')

async function openDetails(asset: CmsMediaItem) {
  selectedAsset.value = asset
  confirmingDelete.value = false
  detailError.value = ''
  await nextTick()
  detailDialog.value?.showModal()
}

function toggleArchiveView() {
  page.value = 1
  status.value = status.value === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE'
  galleryNotice.value = ''
}

async function changeAsset(action: 'delete' | 'restore') {
  const asset = selectedAsset.value
  if (!asset || saving.value) return
  galleryNotice.value = ''
  detailError.value = ''
  saving.value = true
  try {
    if (action === 'delete') await deleteArticleAsset($api, asset.id)
    else await updateArticleAsset($api, asset.id, { archived: false })
    detailDialog.value?.close()
    galleryTitle.value?.focus()
    page.value = 1
    galleryNotice.value = action === 'delete' ? 'Aset dan file berhasil dihapus permanen.' : 'Aset dipulihkan ke galeri.'
    await queryClient.invalidateQueries({ queryKey })
  } catch (error) {
    const status = isAxiosError(error) ? error.response?.status : undefined
    detailError.value = status === 404
      ? 'Aset tidak ditemukan. Tutup pratinjau dan muat ulang galeri.'
      : status === 409
        ? 'Aset masih dipakai artikel, draft, atau banner. Lepaskan gambar dari konten tersebut sebelum menghapusnya.'
        : 'Perubahan aset gagal disimpan. Coba lagi.'
  } finally {
    saving.value = false
  }
}

async function upload() {
  if (uploading.value) return
  uploadError.value = ''
  uploadMessage.value = ''
  const file = fileInput.value?.files?.[0]
  if (!file || !supportedTypes.includes(file.type) || file.size > maxBytes) {
    uploadError.value = 'Pilih gambar JPEG, PNG, atau WebP dengan ukuran maksimal 5 MB.'
    return
  }

  uploading.value = true
  try {
    await uploadArticleAsset($api, file, uploadKind.value)
    if (fileInput.value) fileInput.value.value = ''
    page.value = 1
    status.value = 'ACTIVE'
    if (kind.value) kind.value = uploadKind.value
    uploadMessage.value = 'Gambar berhasil diunggah.'
    await queryClient.invalidateQueries({ queryKey })
  } catch (error) {
    const status = isAxiosError(error) ? error.response?.status : undefined
    uploadError.value = status === 400 || status === 413
      ? 'Gambar ditolak. Pastikan file tidak rusak, formatnya JPEG, PNG, atau WebP, dan ukurannya maksimal 5 MB.'
      : 'Gambar gagal diunggah. Coba lagi.'
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header>
      <p class="text-[11px] font-semibold tracking-[0.16em] text-primary-500">MANAJEMEN KONTEN</p>
      <h1 class="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.04em] text-text-secondary sm:text-[32px]">Media</h1>
      <p class="mt-2 text-[13px] leading-6 text-text-tertiary">Lihat dan unggah gambar untuk artikel. Ilustrasi banner dikelola lewat menu Banner.</p>
    </header>

    <section class="rounded-xl border border-border-200 bg-white p-4 sm:p-6" aria-labelledby="media-upload-title">
      <h2 id="media-upload-title" class="text-[15px] font-semibold text-text-secondary">Unggah gambar</h2>
      <p id="media-upload-hint" class="mt-1 text-[12px] text-text-tertiary">JPEG, PNG, atau WebP. Maksimal 5 MB per gambar.</p>
      <form class="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-end" @submit.prevent="upload">
        <label class="flex min-w-0 flex-col gap-1 text-[12px] font-normal text-text-secondary sm:w-36">
          Tipe unggahan
          <span class="relative block">
            <select v-model="uploadKind" :disabled="uploading" :class="selectClass">
              <option value="ARTICLE_COVER">Cover</option>
              <option value="ARTICLE_BODY">Isi artikel</option>
            </select>
            <ChevronDown :size="14" :class="chevronClass" aria-hidden="true" />
          </span>
        </label>
        <label class="flex min-w-0 flex-col gap-1 text-[12px] font-normal text-text-secondary sm:flex-1">
          File gambar
          <input ref="fileInput" type="file" required :accept="supportedTypes.join(',')" :disabled="uploading" aria-describedby="media-upload-hint" :class="controlClass" class="w-full font-normal file:mr-2 file:rounded file:border-0 file:bg-primary-500 file:px-2 file:py-1 file:text-white" @change="uploadError = ''; uploadMessage = ''">
        </label>
        <button type="submit" :disabled="uploading" class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 text-[13px] font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:opacity-50">
          <Upload :size="16" aria-hidden="true" /> {{ uploading ? 'Mengunggah…' : 'Unggah gambar' }}
        </button>
      </form>
      <p v-if="uploadError" role="alert" class="mt-3 text-[12px] text-error-700">{{ uploadError }}</p>
      <p v-else-if="uploadMessage" role="status" class="mt-3 text-[12px] text-green-800">{{ uploadMessage }}</p>
    </section>

    <section class="min-w-0 rounded-xl border border-border-200 bg-white p-4 sm:p-6" aria-labelledby="media-gallery-title">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="media-gallery-title" ref="galleryTitle" tabindex="-1" class="text-[15px] font-semibold text-text-secondary">{{ status === 'ARCHIVED' ? 'Arsip media' : 'Galeri media' }}</h2>
          <p v-if="data && !isError" class="mt-1 text-[12px] text-text-tertiary">{{ data.pagination.total }} aset</p>
        </div>
        <div class="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-1">
          <label class="flex w-36 min-w-0 flex-col gap-1 text-[12px] font-normal text-text-secondary">
            Jenis aset
            <span class="relative block">
              <select v-model="kind" :class="selectClass" @change="page = 1">
                <option value="">Semua jenis</option>
                <option v-for="(label, value) in labels" :key="value" :value="value">{{ label }}</option>
              </select>
              <ChevronDown :size="14" :class="chevronClass" aria-hidden="true" />
            </span>
          </label>
          <button type="button" class="min-h-11 text-[12px] font-normal text-text-tertiary hover:text-primary-600 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" @click="toggleArchiveView">
            {{ status === 'ARCHIVED' ? 'Kembali ke galeri' : 'Lihat arsip' }}
          </button>
        </div>
      </div>

      <p role="status" class="text-[12px] text-green-800" :class="galleryNotice && 'mt-3'">{{ galleryNotice }}</p>
      <p v-if="isPending" role="status" class="py-10 text-center text-[13px] text-text-tertiary">Memuat media…</p>
      <div v-else-if="isError" class="py-10 text-center text-[13px] text-text-secondary">
        <p role="alert" class="mb-3">Galeri media belum dapat dimuat.</p>
        <button type="button" :class="buttonClass" @click="refetch()">Coba lagi</button>
      </div>
      <template v-else-if="data">
        <p v-if="!data.items.length" role="status" class="py-10 text-center text-[13px] text-text-tertiary">{{ status === 'ARCHIVED' ? 'Tidak ada aset di arsip.' : kind ? 'Belum ada aset untuk jenis ini.' : 'Belum ada aset. Unggah gambar untuk memulai.' }}</p>
        <ul v-else class="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-4">
          <li v-for="asset in data.items" :key="asset.id" class="min-w-0 overflow-hidden rounded-lg border border-border-200">
            <button type="button" aria-haspopup="dialog" :aria-label="`Buka pratinjau ${labels[asset.kind]}`" class="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600" @click="openDetails(asset)">
              <img :src="asset.url" alt="" :width="asset.width" :height="asset.height" loading="lazy" decoding="async" class="aspect-video w-full border-b border-border-200 object-contain">
              <span class="block p-3">
                <span class="block text-[13px] font-semibold text-text-secondary">{{ labels[asset.kind] }}</span>
                <span class="mt-1 block text-[12px] text-text-tertiary">{{ asset.width }} × {{ asset.height }} px · {{ sizeFormat.format(asset.sizeBytes / 1024) }} KB</span>
                <time :datetime="asset.createdAt" class="block text-[12px] text-text-tertiary">{{ dateFormat.format(new Date(asset.createdAt)) }}</time>
              </span>
            </button>
          </li>
        </ul>

        <nav v-if="data.pagination.totalPages > 1 || page > 1" aria-label="Halaman galeri media" class="mt-5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-text-secondary">
          <button type="button" :class="buttonClass" :disabled="page <= 1" @click="page--">Sebelumnya</button>
          <span>Halaman {{ page }} / {{ Math.max(page, data.pagination.totalPages) }}</span>
          <button type="button" :class="buttonClass" :disabled="page >= data.pagination.totalPages" @click="page++">Berikutnya</button>
        </nav>
      </template>
    </section>

    <dialog ref="detailDialog" aria-labelledby="media-detail-title" class="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl border border-border-200 bg-white p-4 text-text-secondary shadow-xl backdrop:bg-black/40 sm:p-6" @cancel="saving && $event.preventDefault()">
      <template v-if="selectedAsset">
        <header class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 id="media-detail-title" class="text-[16px] font-semibold">Pratinjau aset</h2>
          <button type="button" autofocus :disabled="saving" :class="buttonClass" @click="detailDialog?.close()">Tutup</button>
        </header>
        <img :src="selectedAsset.url" :alt="`Pratinjau ${labels[selectedAsset.kind].toLowerCase()}`" :width="selectedAsset.width" :height="selectedAsset.height" class="aspect-video w-full rounded-lg border border-border-200 object-contain">
        <dl class="my-4 grid grid-cols-2 gap-3 text-[12px]">
          <div><dt class="font-semibold">Jenis aset</dt><dd>{{ labels[selectedAsset.kind] }}</dd></div>
          <div><dt class="font-semibold">Tanggal unggah</dt><dd><time :datetime="selectedAsset.createdAt">{{ dateFormat.format(new Date(selectedAsset.createdAt)) }}</time></dd></div>
          <div><dt class="font-semibold">Dimensi</dt><dd>{{ selectedAsset.width }} × {{ selectedAsset.height }} px</dd></div>
          <div><dt class="font-semibold">Ukuran file</dt><dd>{{ sizeFormat.format(selectedAsset.sizeBytes / 1024) }} KB</dd></div>
        </dl>
        <p class="text-[12px] text-text-tertiary">ID aset: <code class="select-all break-all">{{ selectedAsset.id }}</code></p>
        <p v-if="detailError" role="alert" class="mt-3 text-[12px] text-error-700">{{ detailError }}</p>
        <div class="mt-4 border-t border-border-200 pt-4">
          <div v-if="!confirmingDelete" class="flex flex-wrap gap-2">
            <button type="button" :disabled="saving" :class="buttonClass" @click="confirmingDelete = true">Hapus permanen</button>
            <button v-if="selectedAsset.archivedAt" type="button" :disabled="saving" :class="buttonClass" @click="changeAsset('restore')">Pulihkan ke galeri</button>
          </div>
          <div v-else>
            <p class="mb-3 text-[13px]">File akan dihapus dari penyimpanan dan tidak bisa dipulihkan. Aset yang masih dipakai tidak akan dihapus.</p>
            <div class="flex flex-wrap gap-2">
              <button type="button" :disabled="saving" :class="buttonClass" @click="confirmingDelete = false; detailError = ''">Batal</button>
              <button type="button" :disabled="saving" class="min-h-11 rounded-lg bg-primary-600 px-4 text-[13px] font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:opacity-50" @click="changeAsset('delete')">{{ saving ? 'Menghapus…' : 'Ya, hapus permanen' }}</button>
            </div>
          </div>
        </div>
      </template>
    </dialog>
  </div>
</template>
