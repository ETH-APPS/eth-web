<script setup lang="ts">
import { Pencil, Trash2 } from 'lucide-vue-next'
import { useQueryClient } from '@tanstack/vue-query'
import { isAxiosError } from 'axios'
import { toast } from 'vue-sonner'
import type { CmsArticleListItem } from '~/types/article-list'
import { cmsDashboardKey } from '~/composables/useCmsDashboard'
import { deleteArticleDraft } from '~/services/api/articles'
import { articleDeleteMessage } from '~/utils/api-error'
import { formatArticleSchedule } from '~/utils/article-schedule'

defineProps<{ articles: CmsArticleListItem[], showSummary?: boolean }>()
const emit = defineEmits<{ removed: [] }>()
const { $api } = useNuxtApp()
const { remove } = useCreateArticle()
const client = useQueryClient()
const list = useTemplateRef<HTMLDivElement>('list')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const dialogTitle = useId()
const target = shallowRef<CmsArticleListItem>()
const deleting = ref(false)
const deleteError = ref('')

const actionClass = 'inline-flex items-center justify-center rounded-lg text-text-tertiary transition-colors hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500'
const articleStatus = {
  PUBLISHED: { label: 'Terbit', css: 'bg-[#edf8f2] text-[#25864d]' },
  DRAFT: { label: 'Draft', css: 'bg-primary-50 text-primary-600' },
  SCHEDULED: { label: 'Terjadwal', css: 'bg-[#fffbeb] text-warning-700' },
}
const date = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })

function editPath(article: CmsArticleListItem) {
  const mode = { DRAFT: 'draft', PUBLISHED: 'revision', SCHEDULED: 'cms' }[article.status]
  return `/articles/${encodeURIComponent(article.id)}/edit?${mode}=1`
}

function title(article: CmsArticleListItem) { return article.title?.trim() || 'Tanpa judul' }
function firstName(name: string) { return name.trim().split(/\s+/)[0] }

function askDelete(article: CmsArticleListItem) {
  target.value = article
  deleteError.value = ''
  dialog.value?.showModal()
}

async function confirmDelete() {
  const article = target.value
  if (!article || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    if (article.status === 'DRAFT') await deleteArticleDraft($api, article.id)
    else await remove(article.id)
    toast.success(`Artikel “${title(article)}” berhasil dihapus.`)
  } catch (error) {
    if (!isAxiosError(error) || error.response?.status !== 404) {
      deleteError.value = articleDeleteMessage(error)
      toast.error(deleteError.value)
      return
    }
    toast.info('Artikel sudah tidak ada. Daftar diperbarui.')
  } finally {
    deleting.value = false
  }
  dialog.value?.close()
  list.value?.focus({ preventScroll: true })
  void client.invalidateQueries({ queryKey: cmsDashboardKey })
  await client.invalidateQueries({ queryKey: ['articles', 'cms-list'] })
  emit('removed')
}
</script>

<template>
  <div ref="list" tabindex="-1" class="@container min-w-0">
    <ul class="divide-y divide-border-200" :class="showSummary ? 'lg:@min-[580px]:hidden' : 'xl:@min-[860px]:hidden'" role="list">
      <li v-for="article in articles" :key="`${article.kind ?? article.status}:${article.id}`" :class="showSummary ? 'py-3' : 'p-5 sm:p-6'">
        <div class="flex min-w-0" :class="showSummary ? 'gap-2' : 'gap-3'">
          <CmsArticleListCover :url="article.cover?.url" :alt="article.coverImageAlt" />
          <div class="min-w-0">
            <h3 class="text-[13px] font-semibold leading-5 text-text-secondary" :class="showSummary ? 'truncate' : 'wrap-anywhere'" :title="showSummary ? title(article) : undefined">{{ title(article) }}</h3>
            <p v-if="showSummary" class="mt-1 truncate text-[11px] text-text-tertiary" :title="article.metaDescription || undefined">{{ article.metaDescription || 'Belum ada ringkasan' }}</p>
            <p v-else-if="article.status === 'PUBLISHED'" class="mt-1 truncate text-[11px] text-text-disable">/artikel/{{ article.slug }}</p>
            <span v-if="article.hasRevisionDraft || article.articleId" class="mt-1 inline-block rounded-full bg-primary-50 px-2 py-1 text-[10px] text-primary-600">Revisi</span>
          </div>
        </div>
        <dl class="grid grid-cols-2 gap-x-4 text-[11px]" :class="showSummary ? 'mt-2 gap-y-1' : 'mt-4 gap-y-3'">
          <div><dt class="text-text-disable">Kategori</dt><dd class="mt-1 font-medium wrap-anywhere text-text-secondary">{{ article.category?.name || (showSummary ? 'Tanpa kategori' : '—') }}</dd></div>
          <div><dt class="text-text-disable">Status</dt><dd class="mt-1"><span :class="articleStatus[article.status].css" class="inline-block rounded-full px-2.5 py-1 font-medium">{{ articleStatus[article.status].label }}</span><time v-if="article.status === 'SCHEDULED' && article.publishedAt" :datetime="article.publishedAt" class="mt-1 block text-text-tertiary">{{ formatArticleSchedule(article.publishedAt) }}</time></dd></div>
          <div><dt class="text-text-disable">Penulis</dt><dd class="mt-1 font-medium wrap-anywhere text-text-secondary" :title="article.author.name">{{ firstName(article.author.name) }}</dd></div>
          <div><dt class="text-text-disable">Diperbarui</dt><dd class="mt-1 text-text-tertiary"><time :datetime="article.updatedAt">{{ date.format(new Date(article.updatedAt)) }}</time></dd></div>
        </dl>
        <div class="flex flex-wrap justify-end gap-1" :class="showSummary ? 'mt-1' : 'mt-3'">
          <NuxtLink v-if="article.canEdit !== false" :to="editPath(article)" :aria-label="`Ubah artikel ${title(article)}`" title="Ubah" :class="[actionClass, 'size-11']"><Pencil :size="16" aria-hidden="true" /></NuxtLink>
          <button v-if="article.canDelete !== false" type="button" :aria-label="`Hapus artikel ${title(article)}`" title="Hapus" :class="[actionClass, 'size-11']" @click="askDelete(article)"><Trash2 :size="16" aria-hidden="true" /></button>
        </div>
      </li>
    </ul>

    <div class="hidden" :class="showSummary ? 'compact-article-table lg:@min-[580px]:block' : 'overflow-x-auto xl:@min-[860px]:block'">
      <table class="w-full border-collapse text-left" :class="showSummary ? 'table-fixed' : 'min-w-[860px]'">
        <thead class="border-b border-border-200 bg-bg-100 text-[10px] font-semibold uppercase tracking-[0.08em] text-text-disable">
          <tr>
            <th scope="col" class="px-6 py-3">Artikel</th>
            <th scope="col" class="w-44 px-5 py-3 text-center">Kategori</th>
            <th scope="col" class="px-5 py-3">Penulis</th>
            <th scope="col" class="px-5 py-3">Diperbarui</th>
            <th scope="col" class="px-6 py-3">Status</th>
            <th scope="col" class="w-px py-3 pr-6 pl-2"><span class="sr-only">Aksi</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border-200">
          <tr v-for="article in articles" :key="`${article.kind ?? article.status}:${article.id}`">
            <td class="px-6 py-3">
              <div class="flex min-w-0 items-center" :class="showSummary ? 'gap-2' : 'gap-3'">
                <CmsArticleListCover v-if="article.cover || showSummary" :url="article.cover?.url" :alt="article.coverImageAlt" />
                <div class="min-w-0">
                  <p class="text-[12px] font-semibold leading-5 text-text-secondary" :class="showSummary ? 'truncate' : 'line-clamp-2 wrap-anywhere'" :title="showSummary ? title(article) : undefined">{{ title(article) }}</p>
                  <p v-if="showSummary" class="mt-0.5 truncate text-[10px] text-text-tertiary" :title="article.metaDescription || undefined">{{ article.metaDescription || 'Belum ada ringkasan' }}</p>
                  <p v-else-if="article.slug" class="mt-0.5 truncate text-[10px] text-text-disable">/artikel/{{ article.slug }}</p>
                </div>
              </div>
            </td>
            <td class="px-5 py-3 text-center"><span v-if="article.category" class="inline-block rounded-full bg-primary-50 px-3 py-1.5 text-[11px] font-medium leading-tight wrap-anywhere text-primary-500">{{ article.category.name }}</span><span v-else>{{ showSummary ? 'Tanpa kategori' : '—' }}</span></td>
            <td class="px-5 py-3 text-[11px] wrap-anywhere text-text-tertiary" :title="article.author.name">{{ firstName(article.author.name) }}</td>
            <td class="px-5 py-3 text-[11px] whitespace-nowrap text-text-tertiary"><time :datetime="article.updatedAt">{{ date.format(new Date(article.updatedAt)) }}</time></td>
            <td class="px-6 py-3"><span :class="articleStatus[article.status].css" class="inline-block rounded-full px-2.5 py-1 text-[10px] font-medium">{{ articleStatus[article.status].label }}</span><span v-if="article.hasRevisionDraft || article.articleId" class="ml-1 inline-block rounded-full bg-primary-50 px-2 py-1 text-[10px] text-primary-600">Revisi</span><time v-if="article.status === 'SCHEDULED' && article.publishedAt" :datetime="article.publishedAt" class="mt-1 block text-[10px] text-text-tertiary">{{ formatArticleSchedule(article.publishedAt) }}</time></td>
            <td class="py-2 pr-6 pl-2">
              <div class="flex items-center justify-end gap-0.5">
                <NuxtLink v-if="article.canEdit !== false" :to="editPath(article)" :aria-label="`Ubah artikel ${title(article)}`" title="Ubah" :class="[actionClass, showSummary ? 'size-11' : 'size-9']"><Pencil :size="16" aria-hidden="true" /></NuxtLink>
                <button v-if="article.canDelete !== false" type="button" :aria-label="`Hapus artikel ${title(article)}`" title="Hapus" :class="[actionClass, showSummary ? 'size-11' : 'size-9']" @click="askDelete(article)"><Trash2 :size="16" aria-hidden="true" /></button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <dialog ref="dialog" :aria-labelledby="dialogTitle" class="m-auto max-h-[calc(100dvh-2rem)] w-[min(92vw,440px)] overflow-auto rounded-xl border border-border-200 bg-bg-0 p-0 shadow-xl backdrop:bg-black/40" @cancel="deleting && $event.preventDefault()">
      <div class="p-5 sm:p-6">
        <h2 :id="dialogTitle" class="text-[16px] font-semibold text-text-secondary">Hapus {{ target?.status === 'DRAFT' ? 'draft' : 'artikel' }}?</h2>
        <p v-if="target" class="mt-2 text-[13px] wrap-anywhere text-text-tertiary">“{{ title(target) }}” akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.</p>
        <p v-if="deleteError" role="alert" class="mt-3 text-[12px] text-primary-700">{{ deleteError }}</p>
        <div class="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" autofocus :disabled="deleting" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-semibold text-text-secondary hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-60" @click="dialog?.close()">Batal</button>
          <button type="button" :disabled="deleting" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-60" @click="confirmDelete">{{ deleting ? 'Menghapus…' : 'Ya, hapus' }}</button>
        </div>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.compact-article-table :is(th, td) { padding-inline: .375rem; overflow-wrap: anywhere; }
.compact-article-table th:nth-child(2) { width: 14%; }
.compact-article-table th:nth-child(3) { width: 11%; }
.compact-article-table th:nth-child(4) { width: 13%; }
.compact-article-table th:nth-child(5) { width: 13%; }
.compact-article-table :is(th, td):nth-child(5) { padding-inline-start: .875rem; }
/* Two 44px targets, a 2px gap, and 1px padding per side. */
.compact-article-table th:last-child { width: 5.75rem; }
.compact-article-table :is(th, td):last-child { padding-inline: .0625rem; }
.compact-article-table td:last-child :is(a, button) { flex-shrink: 0; }
.compact-article-table td:first-child :deep(.article-cover) { width: 3.5rem; height: 2.5rem; }
</style>