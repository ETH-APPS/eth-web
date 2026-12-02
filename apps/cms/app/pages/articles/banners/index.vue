<script setup lang="ts">
import axios from 'axios'
import { Pencil, Plus, Search, Trash2 } from 'lucide-vue-next'
import type { ArticleBanner } from '#shared/types/article'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Banner | ETH Cargo CMS' })

const { banners, isLoading, loadError, reloadBanners, isDeletingBanner, deleteBanner } = useArticleBanners()
const search = ref('')
const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const deleteTarget = shallowRef<ArticleBanner>()
const deleteError = ref('')
const listMessage = ref('')

const searchTerm = computed(() => search.value.trim().toLocaleLowerCase('id'))
const visibleBanners = computed(() => (
  banners.value.filter(banner => banner.title.toLocaleLowerCase('id').includes(searchTerm.value))
))

function askDelete(banner: ArticleBanner) {
  listMessage.value = ''
  deleteError.value = ''
  deleteTarget.value = banner
  deleteDialog.value?.showModal()
}

function closeDeleteDialog() {
  deleteDialog.value?.close()
  deleteTarget.value = undefined
  deleteError.value = ''
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || isDeletingBanner.value) return
  deleteError.value = ''

  try {
    await deleteBanner(target.id)
    closeDeleteDialog()
    listMessage.value = `Banner “${target.title}” berhasil dihapus.`
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    if (status === 409)
      deleteError.value = 'Banner ini masih dipakai oleh artikel. Ganti banner pada artikel tersebut terlebih dahulu.'
    else if (status === 404) {
      closeDeleteDialog()
      listMessage.value = 'Banner sudah tidak ada. Daftar diperbarui.'
      await reloadBanners()
    }
    else
      deleteError.value = 'Banner gagal dihapus. Coba lagi.'
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-[11px] font-semibold tracking-[0.16em] text-primary-500">MANAJEMEN KONTEN</p>
        <h1 class="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.04em] text-text-secondary sm:text-[32px]">Banner</h1>
        <p class="mt-2 text-[13px] leading-6 text-text-tertiary">Kelola banner yang dapat digunakan di halaman artikel.</p>
      </div>
      <NuxtLink to="/articles/banners/create" class="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-500 px-5 text-[13px] font-semibold text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
        <Plus :size="15" aria-hidden="true" /> Buat banner
      </NuxtLink>
    </header>

    <p v-if="listMessage" role="status" class="rounded-lg border border-border-200 bg-bg-100 px-4 py-3 text-[12px] text-green-800">{{ listMessage }}</p>

    <section class="min-w-0 overflow-hidden rounded-xl border border-border-200 bg-bg-0" aria-labelledby="banner-list-title">
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-border-200 px-4 py-4 sm:px-6">
        <div>
          <h2 id="banner-list-title" class="text-[15px] font-semibold text-text-secondary">Daftar banner</h2>
          <p v-if="!isLoading && (!loadError || banners.length)" class="mt-1 text-[12px] text-text-tertiary">
            {{ banners.length }} banner tersedia
          </p>
        </div>
        <label v-if="banners.length" class="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg border border-border-200 px-3 focus-within:border-primary-500 sm:w-60">
          <Search :size="15" class="shrink-0 text-text-tertiary" aria-hidden="true" />
          <span class="sr-only">Cari judul banner</span>
          <input v-model="search" type="search" maxlength="180" placeholder="Cari judul banner..." class="min-w-0 flex-1 bg-transparent text-[12px] text-text-secondary outline-none placeholder:text-text-tertiary">
        </label>
      </div>

      <div v-if="isLoading" role="status" class="px-5 py-10 text-center text-[13px] text-text-tertiary">Memuat banner...</div>
      <div v-else-if="loadError && !banners.length" class="px-5 py-10 text-center">
        <p class="text-[13px] text-text-secondary">Daftar banner belum dapat dimuat.</p>
        <button type="button" class="mt-2 min-h-11 rounded px-3 text-[13px] font-semibold text-primary-500 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-primary-500" @click="reloadBanners()">Coba lagi</button>
      </div>
      <p v-else-if="!banners.length" class="px-5 py-10 text-center text-[13px] text-text-tertiary">Belum ada banner. Pilih Buat banner untuk menambahkan banner pertama.</p>
      <p v-else-if="!visibleBanners.length" role="status" class="px-5 py-10 text-center text-[13px] text-text-tertiary">Tidak ada banner yang cocok dengan pencarian.</p>

      <ul v-else class="divide-y divide-border-200">
        <li v-for="banner in visibleBanners" :key="banner.id" class="space-y-4 px-4 py-5 sm:px-6">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p class="wrap-anywhere text-[13px] font-semibold text-text-secondary">{{ banner.title }}</p>
                <span v-if="banner.isDefault" class="rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-800">Default</span>
              </div>
              <p class="mt-0.5 line-clamp-2 wrap-anywhere text-[11px] leading-relaxed text-text-tertiary">{{ banner.description }}</p>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <NuxtLink :to="`/articles/banners/${banner.id}/edit`" :aria-label="`Ubah banner ${banner.title}`" title="Ubah" class="inline-flex size-11 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-bg-100 hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
                <Pencil :size="16" aria-hidden="true" />
              </NuxtLink>
              <button type="button" :aria-label="`Hapus banner ${banner.title}`" title="Hapus" class="inline-flex size-11 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-bg-100 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="askDelete(banner)">
                <Trash2 :size="16" aria-hidden="true" />
              </button>
            </div>
          </div>

          <CmsBannerPreview :title="banner.title" :description="banner.description" :image="banner.image" />
        </li>
      </ul>
    </section>

    <dialog ref="deleteDialog" aria-labelledby="delete-banner-title" class="m-auto w-[min(92vw,440px)] rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40" @cancel.prevent="closeDeleteDialog">
      <div class="p-5 sm:p-6">
        <h2 id="delete-banner-title" class="text-[16px] font-semibold text-text-secondary">Hapus banner?</h2>
        <p class="mt-2 wrap-anywhere text-[13px] text-text-tertiary">Banner “{{ deleteTarget?.title }}” akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.</p>
        <p v-if="deleteError" role="alert" class="mt-3 text-[12px] text-primary-700">{{ deleteError }}</p>
        <div class="mt-6 flex justify-end gap-2">
          <button type="button" :disabled="isDeletingBanner" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-semibold text-text-secondary hover:text-primary-600 disabled:opacity-60" @click="closeDeleteDialog">Batal</button>
          <button type="button" :disabled="isDeletingBanner" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white transition-colors hover:bg-primary-600 disabled:cursor-wait disabled:opacity-60" @click="confirmDelete">
            {{ isDeletingBanner ? 'Menghapus...' : 'Ya, hapus' }}
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>