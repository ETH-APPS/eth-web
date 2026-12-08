<script setup lang="ts">
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import type { GlossaryEntry } from '#shared/types/glossary'
import { cmsAccessError, cmsApiFailure } from '~/utils/api-error'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Glosarium | ETH Cargo CMS', bodyAttrs: { class: 'cms-glossary-page' } })

const page = ref(1)
const searchInput = ref('')
const search = ref('')
const { query: { data, error, isPending, isError, refetch }, save, remove, refresh } = useGlossary(page, search)
const { logout, isLoggingOut } = useAuth()
const loadAccessError = computed(() => cmsAccessError(cmsApiFailure(error.value).status))

const editorDialog = useTemplateRef<HTMLDialogElement>('editorDialog')
const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const editor = useTemplateRef('editor')
const addButton = useTemplateRef<HTMLButtonElement>('addButton')
const editorMode = ref<'create' | 'edit'>()
const target = shallowRef<GlossaryEntry>()
const deleting = ref(false)
const deleteError = ref('')
const deleteAccessLost = ref(false)
let opener: HTMLElement | undefined

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border-200 px-3 text-[12px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-50'
const primary = 'border-primary-500 bg-primary-500 text-white enabled:hover:bg-primary-600'
const dialog = 'fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-lg border border-border-200 bg-bg-0 p-4 shadow-xl backdrop:bg-black/40 sm:p-6'

watch(data, (result) => {
  if (result && page.value > Math.max(1, result.pagination.totalPages))
    page.value = Math.max(1, result.pagination.totalPages)
})

function searchEntries() {
  page.value = 1
  search.value = searchInput.value.trim()
}

async function openEditor(event: MouseEvent, entry?: GlossaryEntry) {
  opener = event.currentTarget as HTMLElement
  target.value = entry
  editorMode.value = entry ? 'edit' : 'create'
  editorDialog.value?.showModal()
  await nextTick()
  editor.value?.focus()
}

function askDelete(event: MouseEvent, entry: GlossaryEntry) {
  opener = event.currentTarget as HTMLElement
  target.value = entry
  deleteError.value = ''
  deleteAccessLost.value = false
  deleteDialog.value?.showModal()
}

function resetDialog() {
  editorMode.value = undefined
  target.value = undefined
  const focusTarget = opener?.isConnected ? opener : addButton.value
  focusTarget?.focus()
  opener = undefined
}

function closeEditor() {
  if (editor.value?.saving) return
  editorDialog.value?.close()
  resetDialog()
}

function saved() {
  toast.success(editorMode.value === 'edit' ? 'Keyword berhasil diperbarui.' : 'Keyword berhasil ditambahkan.')
  editorDialog.value?.close()
  resetDialog()
}

function closeDelete() {
  deleteDialog.value?.close()
  resetDialog()
}

async function confirmDelete() {
  if (!target.value || deleting.value || deleteAccessLost.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await remove(target.value.id)
    toast.success('Keyword berhasil dihapus.')
    // The row (and opener) no longer exists after refetch.
    opener = undefined
    closeDelete()
  } catch (err) {
    const { status } = cmsApiFailure(err)
    if (status === 404) {
      toast.info('Entri sudah dihapus. Daftar dimuat ulang.')
      void refresh()
      opener = undefined
      closeDelete()
    } else {
      deleteAccessLost.value = status === 401 || status === 403
      deleteError.value = cmsAccessError(status) || 'Keyword gagal dihapus. Coba lagi.'
    }
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-[11px] font-semibold tracking-[0.16em] text-primary-500">MANAJEMEN KONTEN</p>
        <h1 class="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.04em] text-text-secondary sm:text-[32px]">Glosarium</h1>
        <p class="mt-2 text-[13px] leading-6 text-text-tertiary">Kelola keyword dan artikel terbit yang dituju pembaca.</p>
      </div>
      <button ref="addButton" type="button" :class="[button, primary]" @click="openEditor($event)">
        <Plus :size="16" aria-hidden="true" /> Tambah keyword
      </button>
    </header>

    <section aria-labelledby="glossary-list-heading" class="min-w-0 rounded-xl border border-border-200 bg-bg-0">
      <div class="flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
        <h2 id="glossary-list-heading" class="text-[15px] font-semibold text-text-secondary">Daftar keyword</h2>
        <form class="w-full sm:max-w-xs" @submit.prevent="searchEntries">
          <label for="glossary-search" class="mb-1.5 block text-[12px] font-medium text-text-tertiary">Cari glosarium</label>
          <div class="flex gap-2">
            <input id="glossary-search" v-model="searchInput" type="search" maxlength="200" placeholder="Keyword atau judul artikel" class="min-h-11 w-full min-w-0 rounded-lg border border-border-200 px-3 text-[12px] focus:border-primary-500 focus:ring-2 focus:ring-primary-100 focus:outline-none">
            <button :class="button" type="submit">Cari</button>
          </div>
        </form>
      </div>

      <p v-if="isPending" role="status" class="border-t border-border-200 p-5 text-[13px] text-text-tertiary">Memuat glosarium…</p>
      <div v-else-if="isError" class="space-y-2 border-t border-border-200 p-5">
        <p role="alert" class="text-[13px] text-primary-700">{{ loadAccessError || 'Daftar keyword gagal dimuat.' }}</p>
        <button v-if="loadAccessError" type="button" :class="button" :disabled="isLoggingOut" @click="logout()">Masuk kembali</button>
        <button v-else type="button" :class="button" @click="refetch()">Coba lagi</button>
      </div>
      <p v-else-if="!data?.items.length" role="status" class="border-t border-border-200 p-5 text-[13px] text-text-tertiary">
        {{ search ? 'Tidak ada keyword yang cocok.' : 'Belum ada keyword. Pilih Tambah keyword untuk mulai.' }}
      </p>
      <ul v-else class="divide-y divide-border-200 border-t border-border-200" aria-label="Entri glosarium">
        <li v-for="entry in data.items" :key="entry.id" class="grid gap-2 px-4 py-3 text-[13px] sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] lg:items-center lg:gap-4">
          <p class="font-semibold text-text-secondary [overflow-wrap:anywhere]">{{ entry.keyword }}</p>
          <div class="min-w-0 [overflow-wrap:anywhere]">
            <p class="text-[11px] text-text-tertiary">Artikel tujuan</p>
            <p class="font-medium text-text-secondary">{{ entry.article?.title ?? 'Belum ada artikel' }}</p>
            <p v-if="entry.article" class="text-[11px] text-text-tertiary">{{ entry.article.slug }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" :class="button" :aria-label="`Ubah ${entry.keyword}`" @click="openEditor($event, entry)">
              <Pencil :size="14" aria-hidden="true" /> Ubah
            </button>
            <button type="button" :class="button" :aria-label="`Hapus ${entry.keyword}`" @click="askDelete($event, entry)">
              <Trash2 :size="14" aria-hidden="true" /> Hapus
            </button>
          </div>
        </li>
      </ul>

      <nav v-if="page > 1 || (data?.pagination.totalPages ?? 0) > 1" aria-label="Halaman glosarium" class="flex flex-wrap items-center justify-end gap-2 border-t border-border-200 p-4 sm:p-5">
        <button type="button" :class="button" :disabled="page <= 1" @click="page--">Sebelumnya</button>
        <span class="text-[11px] text-text-tertiary" aria-live="polite">Hal. {{ page }}<template v-if="data"> / {{ Math.max(1, data.pagination.totalPages) }}</template></span>
        <button type="button" :class="button" :disabled="page >= (data?.pagination.totalPages ?? page)" @click="page++">Berikutnya</button>
      </nav>
    </section>

    <dialog ref="editorDialog" aria-labelledby="glossary-editor-title" :class="dialog" class="max-w-[560px]" @cancel.prevent="closeEditor">
      <h2 id="glossary-editor-title" class="mb-4 text-[17px] font-semibold text-text-secondary">{{ editorMode === 'edit' ? 'Ubah keyword' : 'Tambah keyword' }}</h2>
      <CmsGlossaryForm v-if="editorMode" ref="editor" :entry="target" :save="save" @cancel="closeEditor" @saved="saved" @missing="refresh()" />
    </dialog>

    <dialog ref="deleteDialog" aria-labelledby="glossary-delete-title" aria-describedby="glossary-delete-description" :class="dialog" class="max-w-[440px]" @cancel.prevent="!deleting && closeDelete()">
      <h2 id="glossary-delete-title" class="text-[17px] font-semibold text-text-secondary">Hapus keyword?</h2>
      <p v-if="target" id="glossary-delete-description" class="mt-2 text-[13px] leading-6 text-text-tertiary [overflow-wrap:anywhere]">
        Hapus <strong>{{ target.keyword }}</strong>?
        <template v-if="target.article"> Keyword ini menuju <strong>{{ target.article.title }}</strong>. Artikel tujuan tidak ikut dihapus.</template>
        <template v-else> Belum ada artikel yang ditautkan ke keyword ini.</template>
      </p>
      <p v-if="deleteError" role="alert" class="mt-3 text-[13px] text-primary-700">{{ deleteError }}</p>
      <div class="mt-4 flex flex-wrap justify-end gap-2">
        <button v-if="deleteAccessLost" type="button" :class="button" :disabled="isLoggingOut" @click="logout()">Masuk kembali</button>
        <button type="button" autofocus :class="button" :disabled="deleting" @click="closeDelete">Batal</button>
        <button type="button" :class="[button, primary]" :disabled="deleting || deleteAccessLost" @click="confirmDelete">{{ deleting ? 'Menghapus…' : 'Hapus keyword' }}</button>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
/* At 320px a classic vertical scrollbar leaves less than 320px for the shell. */
:global(body.cms-glossary-page) {
  min-width: 0;
}
</style>