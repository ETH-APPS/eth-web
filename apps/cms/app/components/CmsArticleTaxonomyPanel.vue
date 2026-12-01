<script setup lang="ts">
import axios from 'axios'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import type { TaxonomyResource } from '~/services/api/articles'

const props = defineProps<{
  resource: TaxonomyResource
  label: string
  description: string
  placeholder: string
  showFormInitially?: boolean
}>()

const {
  items,
  isLoading,
  loadError,
  reload,
  isCreating,
  create,
  isUpdating,
  update,
  isDeleting,
  remove,
} = useArticleTaxonomy(props.resource)

const panelId = useId()
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')
const openButton = useTemplateRef<HTMLButtonElement>('openButton')
const editInput = useTemplateRef<HTMLInputElement[]>('editInput')

// Kategori dan tag sama-sama mendukung ubah/hapus di backend.
const canManage = computed(() => true)

// create form
const formOpen = ref(props.showFormInitially ?? false)
const name = ref('')
const errorMessage = ref('')
const successMessage = ref('')

// list actions (edit / delete)
const editingId = ref<string | null>(null)
const editName = ref('')
const editError = ref('')
const deletingId = ref<string | null>(null)
const deleteError = ref('')
const listMessage = ref('')

function getStatus(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined
}

async function openForm() {
  formOpen.value = true
  await nextTick()
  nameInput.value?.focus()
}

async function closeForm() {
  formOpen.value = false
  name.value = ''
  errorMessage.value = ''
  await nextTick()
  openButton.value?.focus()
}

async function submitForm() {
  if (isCreating.value) return
  errorMessage.value = ''
  successMessage.value = ''

  const value = name.value.trim()
  if (!value) {
    errorMessage.value = `Nama ${props.label} wajib diisi.`
    return
  }

  try {
    const created = await create(value)
    name.value = ''
    successMessage.value = `“${created.name}” berhasil ditambahkan.`
  } catch (error) {
    const status = getStatus(error)
    if (status === 409)
      errorMessage.value = `Nama ${props.label} tersebut sudah digunakan.`
    else if (status === 400)
      errorMessage.value = `Masukkan nama ${props.label} yang dapat digunakan sebagai slug.`
    else
      errorMessage.value = `Gagal menyimpan ${props.label}. Coba lagi.`
  }
}

async function startEdit(item: { id: string, name: string }) {
  cancelDelete()
  listMessage.value = ''
  editingId.value = item.id
  editName.value = item.name
  editError.value = ''
  await nextTick()
  editInput.value?.[0]?.focus()
}

function cancelEdit() {
  editingId.value = null
  editName.value = ''
  editError.value = ''
}

async function submitEdit(id: string) {
  if (isUpdating.value) return
  editError.value = ''

  const value = editName.value.trim()
  if (!value) {
    editError.value = `Nama ${props.label} wajib diisi.`
    return
  }

  try {
    const updated = await update(id, value)
    cancelEdit()
    listMessage.value = `“${updated.name}” berhasil diperbarui.`
  } catch (error) {
    const status = getStatus(error)
    if (status === 409)
      editError.value = `Nama ${props.label} tersebut sudah digunakan.`
    else if (status === 400)
      editError.value = `Masukkan nama ${props.label} yang dapat digunakan sebagai slug.`
    else if (status === 404) {
      cancelEdit()
      listMessage.value = `${props.label} tidak ditemukan. Daftar diperbarui.`
      await reload()
    }
    else
      editError.value = `Gagal memperbarui ${props.label}. Coba lagi.`
  }
}

function askDelete(id: string) {
  cancelEdit()
  listMessage.value = ''
  deletingId.value = id
  deleteError.value = ''
}

function cancelDelete() {
  deletingId.value = null
  deleteError.value = ''
}

async function confirmDelete(item: { id: string, name: string }) {
  if (isDeleting.value) return
  deleteError.value = ''

  try {
    await remove(item.id)
    cancelDelete()
    listMessage.value = `“${item.name}” berhasil dihapus.`
  } catch (error) {
    const status = getStatus(error)
    if (status === 409)
      deleteError.value = `${props.label} ini masih dipakai oleh artikel. Pindahkan artikelnya ke ${props.label} lain terlebih dahulu.`
    else if (status === 404) {
      cancelDelete()
      listMessage.value = `${props.label} sudah tidak ada. Daftar diperbarui.`
      await reload()
    }
    else
      deleteError.value = `Gagal menghapus ${props.label}. Coba lagi.`
  }
}
</script>

<template>
  <div class="min-w-0">
    <section class="overflow-hidden rounded-xl border border-border-200 bg-bg-0" :aria-labelledby="`${panelId}-list-title`">
      <!-- Header -->
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-border-200 px-4 py-5 sm:px-6">
        <div>
          <h2 :id="`${panelId}-list-title`" class="text-[16px] font-semibold text-text-secondary first-letter:uppercase">{{ label }} artikel</h2>
          <p class="mt-1 text-[12px] leading-5 text-text-tertiary">{{ description }}</p>
        </div>
        <button ref="openButton" type="button" :aria-expanded="formOpen" :aria-controls="`${panelId}-form`" class="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="openForm">
          <Plus :size="15" aria-hidden="true" /> Buat {{ label }}
        </button>
      </div>

      <!-- Form buat baru (di atas daftar, tampilan sama dengan form edit) -->
      <div v-show="formOpen" :id="`${panelId}-form`" class="border-b border-border-200 px-4 py-4 sm:px-6">
        <form class="space-y-3" :aria-label="`Buat ${label}`" @submit.prevent="submitForm">
          <div>
            <label :for="`${panelId}-name`" class="block text-[12px] font-medium text-text-secondary">Nama {{ label }}</label>
            <input
              :id="`${panelId}-name`"
              ref="nameInput"
              v-model="name"
              type="text"
              required
              maxlength="100"
              :placeholder="placeholder"
              :disabled="isCreating"
              :aria-invalid="Boolean(errorMessage)"
              :aria-describedby="errorMessage ? `${panelId}-hint ${panelId}-error` : `${panelId}-hint`"
              class="mt-1.5 block min-h-11 w-full scroll-mt-28 rounded-lg border border-border-200 px-3 py-2.5 text-[13px] text-text-secondary outline-none placeholder:text-text-tertiary focus:border-primary-500 disabled:opacity-60"
              @input="errorMessage = ''; successMessage = ''"
              @keydown.esc="closeForm"
            >
            <p :id="`${panelId}-hint`" class="mt-1.5 text-[11px] text-text-tertiary">Slug dibuat otomatis dari nama.</p>
          </div>
          <p v-if="errorMessage" :id="`${panelId}-error`" role="alert" class="text-[12px] text-primary-700">{{ errorMessage }}</p>
          <p v-if="successMessage" role="status" class="wrap-anywhere text-[12px] text-green-800">{{ successMessage }}</p>
          <div class="flex gap-2">
            <button type="button" :disabled="isCreating" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-semibold text-text-secondary hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60" @click="closeForm">Batal</button>
            <button type="submit" :disabled="isCreating" class="min-h-11 flex-1 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-wait disabled:opacity-60">
              {{ isCreating ? 'Menyimpan...' : `Simpan ${label}` }}
            </button>
          </div>
        </form>
      </div>

      <!-- Pesan hasil edit/hapus -->
      <p v-if="listMessage" role="status" class="wrap-anywhere border-b border-border-200 px-4 py-3 text-[12px] text-green-800 sm:px-6">{{ listMessage }}</p>

      <!-- Daftar -->
      <p v-if="isLoading" role="status" class="px-4 py-8 text-center text-[13px] text-text-tertiary">Memuat {{ label }}...</p>
      <div v-else-if="loadError && !items.length" class="px-4 py-8 text-center text-[13px] text-text-tertiary">
        <p>Daftar {{ label }} belum dapat dimuat.</p>
        <button type="button" class="mt-2 min-h-11 rounded px-3 font-semibold text-primary-500 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-primary-500" @click="reload()">Coba lagi</button>
      </div>
      <p v-else-if="!items.length" class="px-4 py-8 text-center text-[13px] text-text-tertiary">Belum ada {{ label }}.</p>

      <ul v-else class="divide-y divide-border-200 px-4 sm:px-6">
        <li v-for="item in items" :key="item.id" class="py-4">
          <!-- Mode edit -->
          <form v-if="canManage && editingId === item.id" class="space-y-3" @submit.prevent="submitEdit(item.id)">
            <div>
              <label :for="`${panelId}-edit-${item.id}`" class="block text-[12px] font-medium text-text-secondary">Nama {{ label }}</label>
              <input
                :id="`${panelId}-edit-${item.id}`"
                ref="editInput"
                v-model="editName"
                type="text"
                required
                maxlength="100"
                :disabled="isUpdating"
                :aria-invalid="Boolean(editError)"
                :aria-describedby="editError ? `${panelId}-edit-hint-${item.id} ${panelId}-edit-error-${item.id}` : `${panelId}-edit-hint-${item.id}`"
                class="mt-1.5 block min-h-11 w-full rounded-lg border border-border-200 px-3 py-2.5 text-[13px] text-text-secondary outline-none placeholder:text-text-tertiary focus:border-primary-500 disabled:opacity-60"
                @input="editError = ''"
                @keydown.esc="cancelEdit"
              >
              <p :id="`${panelId}-edit-hint-${item.id}`" class="mt-1.5 text-[11px] text-text-tertiary">Slug ikut diperbarui dari nama baru.</p>
            </div>
            <p v-if="editError" :id="`${panelId}-edit-error-${item.id}`" role="alert" class="text-[12px] text-primary-700">{{ editError }}</p>
            <div class="flex gap-2">
              <button type="button" :disabled="isUpdating" class="min-h-11 rounded-lg border border-border-200 px-4 text-[12px] font-semibold text-text-secondary hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60" @click="cancelEdit">Batal</button>
              <button type="submit" :disabled="isUpdating" class="min-h-11 flex-1 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-wait disabled:opacity-60">
                {{ isUpdating ? 'Menyimpan...' : 'Simpan perubahan' }}
              </button>
            </div>
          </form>

          <!-- Mode tampil -->
          <div v-else class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="wrap-anywhere text-[13px] font-medium text-text-secondary">{{ item.name }}</p>
              <p class="mt-1 wrap-anywhere text-[11px] text-text-tertiary"><span class="sr-only">Slug </span>{{ item.slug }}</p>
            </div>
            <div v-if="canManage" class="flex shrink-0 items-center gap-1">
              <button
                type="button"
                :aria-label="`Ubah ${label} ${item.name}`"
                class="inline-flex size-11 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-bg-100 hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-500"
                @click="startEdit(item)"
              >
                <Pencil :size="16" aria-hidden="true" />
              </button>
              <button
                type="button"
                :aria-label="`Hapus ${label} ${item.name}`"
                :aria-expanded="deletingId === item.id"
                class="inline-flex size-11 items-center justify-center rounded-lg text-text-tertiary transition-colors hover:bg-bg-100 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-primary-500"
                @click="askDelete(item.id)"
              >
                <Trash2 :size="16" aria-hidden="true" />
              </button>
            </div>
          </div>

          <!-- Konfirmasi hapus -->
          <div v-if="canManage && deletingId === item.id" class="mt-3 rounded-lg border border-border-200 bg-bg-100 p-3">
            <p class="wrap-anywhere text-[12px] text-text-secondary">Hapus {{ label }} “{{ item.name }}”? Tindakan ini tidak dapat dibatalkan.</p>
            <p v-if="deleteError" role="alert" class="mt-2 text-[12px] text-primary-700">{{ deleteError }}</p>
            <div class="mt-3 flex gap-2">
              <button type="button" :disabled="isDeleting" class="min-h-11 rounded-lg border border-border-200 bg-bg-0 px-4 text-[12px] font-semibold text-text-secondary hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60" @click="cancelDelete">Batal</button>
              <button type="button" :disabled="isDeleting" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-wait disabled:opacity-60" @click="confirmDelete(item)">
                {{ isDeleting ? 'Menghapus...' : 'Ya, hapus' }}
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>