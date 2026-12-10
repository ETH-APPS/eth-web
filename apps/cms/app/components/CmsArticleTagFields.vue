<script setup lang="ts">
import { inputClass, labelClass } from '~/constants/article-form'
import type { ArticleTaxonomy } from '#shared/types/article'

const props = defineProps<{
  availableTags: ArticleTaxonomy[]
  isLoadingOptions: boolean
  isCreatingTag: boolean
  tagError: unknown
  createTag: (name: string) => Promise<ArticleTaxonomy>
  showMissing?: boolean
  label?: string
  error?: string
}>()
const selectedTagIds = defineModel<string[]>({ required: true })
const tagToAdd = ref('')
const newTag = ref('')
const addingTag = ref(false)
const selectedTags = computed(() => props.availableTags.filter(tag => selectedTagIds.value.includes(tag.id)))
const missingTags = computed(() => props.showMissing && !props.isLoadingOptions
  ? selectedTagIds.value.filter(id => !props.availableTags.some(tag => tag.id === id))
  : [])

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
    const tag = await props.createTag(value)
    if (!selectedTagIds.value.includes(tag.id))
      selectedTagIds.value.push(tag.id)
    newTag.value = ''
    addingTag.value = false
  } catch {
    // Pesan kegagalan berasal dari mutation state.
  }
}
</script>

<template>
  <div>
    <label for="article-tag" :class="labelClass">{{ label ?? 'Tag artikel' }}</label>
    <select id="article-tag" v-model="tagToAdd" :disabled="isLoadingOptions" :class="[inputClass, 'min-h-10 disabled:cursor-wait disabled:text-text-disable']" @change="selectTag">
      <option value="">{{ isLoadingOptions ? 'Memuat tag...' : 'Pilih tag untuk ditambahkan' }}</option>
      <option v-for="tag in availableTags.filter(item => !selectedTagIds.includes(item.id))" :key="tag.id" :value="tag.id">{{ tag.name }}</option>
    </select>
    <div v-if="selectedTags.length || missingTags.length" class="mt-2 flex flex-wrap gap-1.5">
      <span v-for="tag in selectedTags" :key="tag.id" class="inline-flex min-h-8 items-center gap-1 rounded border border-border-200 bg-bg-100 px-2 text-[10px] text-text-tertiary">
        {{ tag.name }}
        <button type="button" :aria-label="`Hapus tag ${tag.name}`" class="flex size-6 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-primary-500" @click="removeTag(tag.id)">×</button>
      </span>
      <span v-for="id in missingTags" :key="id" class="inline-flex min-h-8 items-center gap-1 rounded border border-border-200 bg-bg-100 px-2 text-[10px] wrap-anywhere text-text-tertiary">
        Tag tidak tersedia ({{ id }})
        <button type="button" :aria-label="`Hapus tag ${id}`" class="flex size-6 shrink-0 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-primary-500" @click="removeTag(id)">×</button>
      </span>
    </div>
    <p v-if="error" class="mt-1 text-[11px] text-error-600">{{ error }}</p>
    <button type="button" class="mt-2 min-h-8 rounded border border-primary-200 px-2 text-[11px] text-primary-500 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-primary-500" @click="addingTag = !addingTag">+ Tambah tag</button>
    <div v-if="addingTag" class="mt-2 flex gap-2">
      <input v-model="newTag" type="text" maxlength="100" aria-label="Nama tag baru" placeholder="Nama tag" :class="[inputClass, '!mt-0 min-w-0 flex-1']" @keydown.enter.prevent="addTag">
      <button type="button" :disabled="isCreatingTag" class="min-h-10 rounded-lg border border-primary-200 px-3 text-[11px] text-primary-500 disabled:cursor-wait disabled:opacity-60" @click="addTag">{{ isCreatingTag ? 'Menyimpan...' : 'Tambah' }}</button>
    </div>
    <p v-if="tagError" class="mt-1 text-[11px] text-error-600">Tag gagal ditambahkan. Periksa nama lalu coba kembali.</p>
  </div>
</template>
