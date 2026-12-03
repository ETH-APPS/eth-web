<script setup lang="ts">
import { formatArticleSchedule } from '~/utils/article-schedule'
import axios from 'axios'
import { LoaderCircle, Pencil, Trash2 } from 'lucide-vue-next'
import { useQueryClient } from '@tanstack/vue-query'
import { deleteArticleDraft } from '~/services/api/articles'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Artikel | ETH Cargo CMS' })

const {
  articles,
  pagination,
  stats,
  categories,
  page,
  search,
  category,
  applyFilters,
  refresh,
  isLoading,
  isFetching,
  error,
} = useArticles()
const { remove, isDeleting } = useCreateArticle()
const { openRevision, pendingArticleId, revisionError } = useArticleRevision()
const queryClient = useQueryClient()
const { $api } = useNuxtApp()

type ArticleItem = (typeof articles.value)[number]

const searchInput = ref(search.value)
const categoryInput = ref(category.value)
const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const deleteTarget = shallowRef<ArticleItem>()
const deleteError = ref('')
const listMessage = ref('')

const actionClass = 'inline-flex items-center justify-center rounded-lg text-text-tertiary transition-colors hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500'
const articleStatus = {
  PUBLISHED: { label: 'Terbit', css: 'bg-[#edf8f2] text-[#25864d]' },
  DRAFT: { label: 'Draft', css: 'bg-primary-50 text-primary-600' },
  SCHEDULED: { label: 'Terjadwal', css: 'bg-[#fffbeb] text-warning-700' },
} satisfies Record<ArticleItem['status'], { label: string; css: string }>

function editPath(article: Pick<ArticleItem, 'id' | 'status'>) {
  if (article.status === 'DRAFT') return `/articles/${article.id}/edit?draft=1`
  return `/articles/${article.id}/edit?cms=1`
}

function submitFilters() {
  applyFilters({ search: searchInput.value, category: categoryInput.value })
}

function clearFilters() {
  searchInput.value = ''
  categoryInput.value = ''
  applyFilters({ search: '', category: '' })
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0]
}

function askDelete(article: ArticleItem) {
  listMessage.value = ''
  deleteError.value = ''
  deleteTarget.value = article
  deleteDialog.value?.showModal()
}

function closeDeleteDialog() {
  deleteDialog.value?.close()
  deleteTarget.value = undefined
  deleteError.value = ''
}

function cancelDeleteDialog() {
  if (!isDeleting.value)
    closeDeleteDialog()
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || isDeleting.value) return
  deleteError.value = ''

  try {
    if (target.status === 'DRAFT') await deleteArticleDraft($api, target.id)
    else await remove(target.id)
    listMessage.value = `Artikel “${target.title || 'Tanpa judul'}” berhasil dihapus.`
  }
  catch (err) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined
    if (status !== 404) {
      deleteError.value = 'Artikel gagal dihapus. Coba lagi.'
      return
    }
    listMessage.value = 'Artikel sudah tidak ada. Daftar diperbarui.'
  }

  closeDeleteDialog()
  await queryClient.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
  if (!articles.value.length && page.value > 1)
    page.value--
}

const firstItem = computed(() => pagination.value.total ? ((pagination.value.page - 1) * pagination.value.limit) + 1 : 0)
const lastItem = computed(() => Math.min(pagination.value.page * pagination.value.limit, pagination.value.total))
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary-500">MANAJEMEN KONTEN</p>
        <h1 class="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.04em] text-text-secondary sm:text-[32px]">Artikel</h1>
        <p class="mt-2 text-[13px] leading-6 text-text-tertiary">Tulis, kelola, dan publikasikan insight ETH Cargo dari satu tempat.</p>
      </div>
      <NuxtLink to="/articles/create" class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 text-[13px] font-semibold text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
        <span aria-hidden="true" class="text-lg leading-none">+</span> Tulis artikel
      </NuxtLink>
    </header>

    <p v-if="listMessage" role="status" class="rounded-lg border border-border-200 bg-bg-100 px-4 py-3 text-[12px] text-green-800">{{ listMessage }}</p>
    <p v-if="pendingArticleId" role="status" class="sr-only">Membuka draft revisi…</p>
    <p v-if="revisionError" role="alert" class="rounded-lg border border-error-600 bg-primary-50 px-4 py-3 text-[12px] text-error-700">{{ revisionError }}</p>

  <section class="grid grid-cols-1 overflow-hidden rounded-xl border border-border-200 bg-bg-0 sm:grid-cols-2 lg:grid-cols-4" aria-label="Ringkasan artikel">
      <div class="border-b border-border-200 px-5 py-4 sm:border-r sm:border-b-0 sm:px-6">
        <p class="text-[11px] text-text-tertiary">Artikel terbit</p>
        <p class="mt-1 text-[24px] font-semibold leading-none text-text-secondary">{{ stats.published }}</p>
      </div>
      <div class="border-b border-border-200 px-5 py-4 sm:border-r sm:border-b-0 sm:px-6">
        <p class="text-[11px] text-text-tertiary">Draft</p>
        <p class="mt-1 text-[24px] font-semibold leading-none text-primary-500">{{ stats.draft }}</p>
      </div>
      <div class="border-b border-border-200 px-5 py-4 sm:border-r sm:border-b-0 sm:px-6">
        <p class="text-[11px] text-text-tertiary">Artikel terjadwal</p>
        <p class="mt-1 text-[24px] font-semibold leading-none text-text-secondary">{{ stats.scheduled ?? 0 }}</p>
      </div>
      <div class="px-5 py-4 sm:px-6">
        <p class="text-[11px] text-text-tertiary">Kategori tersedia</p>
        <p class="mt-1 text-[24px] font-semibold leading-none text-primary-500">{{ stats.categories.length }}</p>
      </div>
    </section>

    <section class="overflow-hidden rounded-xl border border-border-200 bg-bg-0" aria-labelledby="article-list-title">
      <div class="border-b border-border-200 px-5 py-5 sm:px-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="article-list-title" class="text-[16px] font-semibold text-text-secondary">Daftar artikel</h2>
            <p class="mt-1 text-[12px] text-text-tertiary">Diurutkan berdasarkan artikel terbaru.</p>
          </div>
          <span v-if="isFetching && !isLoading" class="text-[11px] font-medium text-primary-500">Memperbarui...</span>
        </div>

        <form class="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_auto]" @submit.prevent="submitFilters">
          <label class="flex min-h-11 items-center gap-2 rounded-lg border border-border-200 px-3 focus-within:border-primary-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" class="size-4 shrink-0 text-text-disable" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path stroke-linecap="round" d="m16 16 4.5 4.5" /></svg>
            <input v-model="searchInput" type="search" maxlength="200" placeholder="Cari judul atau tag..." class="min-w-0 flex-1 bg-transparent text-[12px] text-text-secondary outline-none placeholder:text-text-disable">
          </label>
          <label>
            <span class="sr-only">Filter kategori</span>
            <select v-model="categoryInput" class="min-h-11 w-full rounded-lg border border-border-200 bg-bg-0 px-3 text-[12px] text-text-secondary outline-none focus:border-primary-500">
              <option value="">Semua kategori</option>
              <option v-for="item in categories" :key="item.id" :value="item.slug">{{ item.name }}</option>
            </select>
          </label>
          <div class="flex gap-2">
            <button type="submit" class="min-h-11 flex-1 rounded-lg bg-primary-500 px-5 text-[12px] font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 md:flex-none">Terapkan</button>
            <button v-if="search || category" type="button" class="min-h-11 rounded-lg px-3 text-[12px] font-semibold text-text-tertiary hover:bg-bg-100 focus-visible:outline-2 focus-visible:outline-primary-500" @click="clearFilters">Reset</button>
          </div>
        </form>
      </div>

      <div v-if="isLoading" class="space-y-3 px-5 py-8 sm:px-6" aria-live="polite" aria-label="Memuat artikel">
        <div v-for="index in 5" :key="index" class="h-16 animate-pulse rounded-lg bg-bg-100" />
      </div>

      <div v-else-if="error" class="px-5 py-12 text-center sm:px-6">
        <h3 class="text-[16px] font-semibold text-text-secondary">Daftar artikel belum dapat dimuat</h3>
        <p class="mt-2 text-[12px] text-text-tertiary">Pastikan API berjalan, lalu coba kembali.</p>
        <button type="button" class="mt-5 min-h-11 rounded-lg border border-primary-500 px-5 text-[12px] font-semibold text-primary-500 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="refresh()">Coba lagi</button>
      </div>

      <div v-else-if="!articles.length" class="px-5 py-12 text-center sm:px-6">
        <h3 class="text-[16px] font-semibold text-text-secondary">Belum ada artikel yang ditemukan</h3>
        <p class="mt-2 text-[12px] text-text-tertiary">Ubah pencarian atau mulai tulis artikel baru.</p>
        <button v-if="search || category" type="button" class="mt-5 min-h-11 rounded-lg border border-primary-500 px-5 text-[12px] font-semibold text-primary-500 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="clearFilters">Hapus filter</button>
      </div>

      <template v-else>
        <ul class="divide-y divide-border-200 xl:hidden">
          <li v-for="article in articles" :key="article.id" class="p-5 sm:p-6">
            <div class="flex min-w-0 gap-3">
              <img v-if="article.cover" :src="article.cover.url" :alt="article.coverImageAlt" width="88" height="56" class="h-14 w-[88px] shrink-0 rounded-lg object-cover">
              <div v-else class="flex h-14 w-[88px] shrink-0 items-center justify-center rounded-lg bg-bg-100 text-[10px] text-text-disable">Draft</div>
              <div class="min-w-0">
                <h3 class="text-[13px] font-semibold leading-5 text-text-secondary">{{ article.title || 'Tanpa judul' }}</h3>
                <p v-if="article.status === 'PUBLISHED'" class="mt-1 truncate text-[11px] text-text-disable">/artikel/{{ article.slug }}</p>
                <span v-if="article.status === 'DRAFT' && article.articleId" class="mt-1 inline-block rounded-full bg-primary-50 px-2 py-1 text-[10px] text-primary-600">Revisi</span>
              </div>
            </div>
            <dl class="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[11px]">
              <div><dt class="text-text-disable">Kategori</dt><dd class="mt-1 font-medium text-text-secondary">{{ article.category?.name || '—' }}</dd></div>
              <div><dt class="text-text-disable">Status</dt><dd class="mt-1"><span :class="articleStatus[article.status].css" class="inline-block rounded-full px-2.5 py-1 font-medium">{{ articleStatus[article.status].label }}</span><time v-if="article.status === 'SCHEDULED'" :datetime="article.publishedAt" class="mt-1 block text-text-tertiary">{{ formatArticleSchedule(article.publishedAt) }}</time></dd></div>
              <div><dt class="text-text-disable">Penulis</dt><dd class="mt-1 font-medium text-text-secondary" :title="article.author.name">{{ firstName(article.author.name) }}</dd></div>
              <div><dt class="text-text-disable">Diperbarui</dt><dd class="mt-1 text-text-tertiary">{{ formatDate(article.updatedAt) }}</dd></div>
            </dl>
            <div class="mt-3 flex justify-end gap-1">
                <button v-if="article.status === 'PUBLISHED'" type="button" :disabled="!!pendingArticleId" :aria-busy="pendingArticleId === article.id" :aria-label="`Ubah artikel ${article.title || 'Tanpa judul'}`" title="Ubah" :class="[actionClass, 'size-11 disabled:opacity-50']" @click="openRevision(article.id)">
                  <LoaderCircle v-if="pendingArticleId === article.id" :size="16" class="motion-safe:animate-spin" aria-hidden="true" />
                  <Pencil v-else :size="16" aria-hidden="true" />
                </button>
                <NuxtLink v-else :to="editPath(article)" :aria-label="`Ubah artikel ${article.title || 'Tanpa judul'}`" title="Ubah" :class="[actionClass, 'size-11']">
                <Pencil :size="16" aria-hidden="true" />
              </NuxtLink>
              <button type="button" :aria-label="`Hapus artikel ${article.title}`" title="Hapus" :class="[actionClass, 'size-11']" @click="askDelete(article)">
                <Trash2 :size="16" aria-hidden="true" />
              </button>
            </div>
          </li>
        </ul>

        <div class="hidden overflow-x-auto xl:block">
          <table class="w-full min-w-[860px] border-collapse text-left">
            <thead class="border-b border-border-200 bg-bg-100 text-[10px] font-semibold uppercase tracking-[0.08em] text-text-disable">
              <tr>
                <th class="px-6 py-3">Artikel</th>
                <th class="w-44 px-5 py-3 text-center">Kategori</th>
                <th class="px-5 py-3">Penulis</th>
                <th class="px-5 py-3">Diperbarui</th>
                <th class="px-6 py-3">Status</th>
                <th class="w-px py-3 pr-6 pl-2"><span class="sr-only">Aksi</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border-200">
              <tr v-for="article in articles" :key="article.id">
                <td class="px-6 py-3">
                  <div class="flex min-w-0 items-center gap-3">
                    <img v-if="article.cover" :src="article.cover.url" :alt="article.coverImageAlt" width="88" height="56" class="h-14 w-[88px] shrink-0 rounded-lg object-cover">
                    <div class="min-w-0">
                      <p class="line-clamp-2 text-[12px] font-semibold leading-5 text-text-secondary">{{ article.title || 'Tanpa judul' }}</p>
                      <p v-if="article.slug" class="mt-0.5 truncate text-[10px] text-text-disable">/artikel/{{ article.slug }}</p>
                    </div>
                  </div>
                </td>
                <td class="px-5 py-3 text-center"><span v-if="article.category" class="inline-block rounded-full bg-primary-50 px-3 py-1.5 text-[11px] font-medium leading-tight text-primary-500">{{ article.category.name }}</span><span v-else>—</span></td>
                <td class="px-5 py-3 text-[11px] text-text-tertiary">{{ firstName(article.author.name) }}</td>
                <td class="whitespace-nowrap px-5 py-3 text-[11px] text-text-tertiary">{{ formatDate(article.updatedAt) }}</td>
                <td class="px-6 py-3"><span :class="articleStatus[article.status].css" class="inline-block rounded-full px-2.5 py-1 text-[10px] font-medium">{{ articleStatus[article.status].label }}</span><span v-if="article.status === 'DRAFT' && article.articleId" class="ml-1 inline-block rounded-full bg-primary-50 px-2 py-1 text-[10px] text-primary-600">Revisi</span><time v-if="article.status === 'SCHEDULED'" :datetime="article.publishedAt" class="mt-1 block text-[10px] text-text-tertiary">{{ formatArticleSchedule(article.publishedAt) }}</time></td>
                <td class="py-2 pr-6 pl-2">
                  <div class="flex items-center justify-end gap-0.5">
                    <button v-if="article.status === 'PUBLISHED'" type="button" :disabled="!!pendingArticleId" :aria-busy="pendingArticleId === article.id" :aria-label="`Ubah artikel ${article.title || 'Tanpa judul'}`" title="Ubah" :class="[actionClass, 'size-9 disabled:opacity-50']" @click="openRevision(article.id)">
                      <LoaderCircle v-if="pendingArticleId === article.id" :size="16" class="motion-safe:animate-spin" aria-hidden="true" />
                      <Pencil v-else :size="16" aria-hidden="true" />
                    </button>
                    <NuxtLink v-else :to="editPath(article)" :aria-label="`Ubah artikel ${article.title || 'Tanpa judul'}`" title="Ubah" :class="[actionClass, 'size-9']">
                      <Pencil :size="16" aria-hidden="true" />
                    </NuxtLink>
                    <button type="button" :aria-label="`Hapus artikel ${article.title}`" title="Hapus" :class="[actionClass, 'size-9']" @click="askDelete(article)">
                      <Trash2 :size="16" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-border-200 px-5 py-4 text-[11px] text-text-tertiary sm:px-6">
          <p>Menampilkan {{ firstItem }}–{{ lastItem }} dari {{ pagination.total }} artikel</p>
          <div class="flex items-center gap-2">
            <button type="button" :disabled="page <= 1 || isFetching" class="min-h-10 rounded-lg border border-border-200 px-3 font-semibold text-text-secondary hover:border-primary-500 disabled:cursor-not-allowed disabled:opacity-40" @click="page--">Sebelum</button>
            <span class="min-w-16 text-center">{{ pagination.page }} / {{ Math.max(pagination.totalPages, 1) }}</span>
        <button type="button" :disabled="page >= pagination.totalPages || isFetching" class="min-h-10 rounded-lg border border-border-200 px-3 font-semibold text-text-secondary hover:border-primary-500 disabled:cursor-not-allowed disabled:opacity-40" @click="page++">Berikutnya</button>
          </div>
        </footer>
      </template>
    </section>

    <dialog ref="deleteDialog" aria-labelledby="delete-article-title" class="m-auto w-[min(92vw,440px)] rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40" @cancel.prevent="cancelDeleteDialog">
      <div class="p-5 sm:p-6">
        <h2 id="delete-article-title" class="text-[16px] font-semibold text-text-secondary">Hapus artikel?</h2>
        <p class="mt-2 wrap-anywhere text-[13px] text-text-tertiary">Artikel “{{ deleteTarget?.title }}” akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.</p>
        <p v-if="deleteError" role="alert" class="mt-3 text-[12px] text-primary-700">{{ deleteError }}</p>
        <div class="mt-6 flex justify-end gap-2">
          <button type="button" :disabled="isDeleting" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-semibold text-text-secondary hover:text-primary-600 disabled:opacity-60" @click="closeDeleteDialog">Batal</button>
          <button type="button" :disabled="isDeleting" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white transition-colors hover:bg-primary-600 disabled:cursor-wait disabled:opacity-60" @click="confirmDelete">
            {{ isDeleting ? 'Menghapus...' : 'Ya, hapus' }}
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>