<script setup lang="ts">
import type { GlossaryArticle, GlossaryEntry, SaveGlossaryEntry } from '#shared/types/glossary'
import { cmsAccessError, cmsApiFailure } from '~/utils/api-error'

const props = defineProps<{
  entry?: GlossaryEntry
  save: (variables: { id?: string, input: SaveGlossaryEntry }) => Promise<GlossaryEntry>
}>()
const emit = defineEmits<{ cancel: [], saved: [entry: GlossaryEntry], missing: [] }>()

const keyword = ref(props.entry?.keyword ?? '')
const selected = shallowRef<GlossaryArticle | null>(props.entry?.article ?? null)
const searchInput = ref('')
const search = ref('')
const page = ref(1)
const saving = ref(false)
const missing = ref(false)
const keywordError = ref('')
const articleError = ref('')
const submitError = ref('')
const keywordInput = useTemplateRef<HTMLInputElement>('keywordInput')
const articleSearch = useTemplateRef<HTMLInputElement>('articleSearch')
const saveNotice = useTemplateRef<HTMLElement>('saveNotice')
const { data, isFetching, isPending, isPlaceholderData, isError, refetch } = useGlossaryArticleChoices(page, search)
const loadingPage = computed(() => isFetching.value && (isPending.value || isPlaceholderData.value))
const canGoBack = computed(() => !loadingPage.value && page.value > 1)
const canGoNext = computed(() => !loadingPage.value && page.value < (data.value?.pagination.totalPages ?? 0))
const { logout, isLoggingOut } = useAuth()
const accessLost = ref(false)

defineExpose({ saving, focus: () => keywordInput.value?.focus() })

const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-border-200 px-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-50'
const input = 'min-h-11 w-full min-w-0 rounded-lg border border-border-200 bg-bg-0 px-3 text-text-secondary focus:border-primary-500 focus:ring-2 focus:ring-primary-100 focus:outline-none'

function findArticles() {
  page.value = 1
  search.value = searchInput.value.trim()
}

function selectArticle(article: GlossaryArticle) {
  if (isPlaceholderData.value) return
  selected.value = article
  articleError.value = ''
}

function changePage(offset: number) {
  if (offset < 0 ? !canGoBack.value : !canGoNext.value) return
  page.value += offset
}

async function detachArticle() {
  selected.value = null
  articleError.value = ''
  await nextTick()
  articleSearch.value?.focus()
}

async function save() {
  if (saving.value || missing.value || accessLost.value) return
  keywordError.value = ''
  articleError.value = ''
  submitError.value = ''
  const length = Array.from(keyword.value.normalize('NFKC').trim().replace(/\s+/gu, ' ')).length
  if (length < 1 || length > 180) keywordError.value = 'Masukkan keyword 1–180 karakter.'
  if (keywordError.value) {
    await nextTick()
    keywordInput.value?.focus()
    return
  }

  saving.value = true
  try {
    const saved = await props.save({ id: props.entry?.id, input: { keyword: keyword.value, articleId: selected.value?.id ?? null } })
    emit('saved', saved)
  } catch (error) {
    const { status, detail } = cmsApiFailure(error)
    const fields = detail?.fields
    if (status === 409 && detail?.code === 'GLOSSARY_KEYWORD_CONFLICT') {
      keywordError.value = 'Keyword ini sudah digunakan.'
    } else if (status === 400 && (fields?.keyword || fields?.articleId)) {
      if (fields.keyword) keywordError.value = 'Keyword tidak valid. Gunakan 1–180 karakter.'
      if (fields.articleId) articleError.value = fields.articleId.includes('ARTICLE_NOT_PUBLISHED')
        ? 'Artikel ini belum terbit. Pilih artikel lain atau lepas tujuan.'
        : 'Artikel tujuan tidak tersedia. Pilih artikel lain atau lepas tujuan.'
    } else if (status === 404 && props.entry) {
      missing.value = true
      submitError.value = 'Entri ini sudah dihapus. Daftar dimuat ulang; perubahan Anda tidak disimpan.'
      emit('missing')
    } else {
      accessLost.value = status === 401 || status === 403
      submitError.value = cmsAccessError(status) || 'Keyword gagal disimpan. Periksa koneksi lalu coba lagi.'
    }
  } finally {
    saving.value = false
  }
  await nextTick()
  if (keywordError.value) keywordInput.value?.focus()
  else if (articleError.value) articleSearch.value?.focus()
  else saveNotice.value?.focus()
}
</script>

<template>
  <form class="space-y-5 text-[13px]" novalidate @submit.prevent="save">
    <div>
      <label for="glossary-keyword" class="mb-1.5 block font-semibold text-text-secondary">Keyword</label>
      <input
        id="glossary-keyword" ref="keywordInput" v-model="keyword" :class="input" type="text"
        placeholder="Contoh: Sea Freight" required :readonly="saving"
        :aria-invalid="Boolean(keywordError)" :aria-describedby="keywordError ? 'glossary-keyword-error' : undefined"
        @input="keywordError = ''"
      >
      <p v-if="keywordError" id="glossary-keyword-error" role="alert" class="mt-1.5 text-primary-700">{{ keywordError }}</p>
    </div>

    <fieldset :disabled="saving || missing || accessLost" class="min-w-0 space-y-3">
      <legend class="mb-1.5 font-semibold text-text-secondary">Artikel tujuan (opsional)</legend>
      <p class="text-text-tertiary">Keyword boleh disimpan sekarang dan ditautkan ke artikel terbit nanti.</p>
      <div class="flex flex-wrap items-center gap-2 rounded-lg border border-border-200 bg-bg-50 px-3 py-2">
        <div class="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]" aria-live="polite">
          <p class="text-[11px] font-semibold text-text-tertiary">Artikel terpilih</p>
          <p class="mt-1 text-text-secondary">{{ selected?.title ?? 'Belum ada artikel' }}</p>
          <p v-if="selected" class="text-[11px] text-text-tertiary">{{ selected.slug }}</p>
        </div>
        <button v-if="selected" type="button" :class="button" @click="detachArticle">Lepas artikel</button>
      </div>
      <p v-if="articleError" id="glossary-article-error" role="alert" class="text-primary-700">{{ articleError }}</p>
      <div>
        <label for="glossary-article-search" class="mb-1.5 block text-[12px] font-medium text-text-tertiary">Cari artikel terbit</label>
        <div class="flex gap-2">
          <input
            id="glossary-article-search" ref="articleSearch" v-model="searchInput" type="search" maxlength="200"
            :class="input" placeholder="Judul atau tag" :aria-describedby="articleError ? 'glossary-article-error' : undefined"
            @keydown.enter.prevent="findArticles"
          >
          <button type="button" :class="button" @click="findArticles">Cari</button>
        </div>
      </div>

      <p v-if="isPending || (isPlaceholderData && !data?.items.length)" role="status" class="text-text-tertiary">Memuat artikel terbit…</p>
      <div v-else-if="isError" class="space-y-2">
        <p role="alert" class="text-primary-700">Pilihan artikel gagal dimuat.</p>
        <button type="button" :class="button" @click="refetch()">Coba lagi</button>
      </div>
      <p v-else-if="!data?.items.length" role="status" class="text-text-tertiary">
        {{ search ? 'Tidak ada artikel terbit yang cocok.' : 'Belum ada artikel terbit.' }}
      </p>
      <div v-else class="relative">
        <p v-if="isPlaceholderData" role="status" class="pointer-events-none absolute inset-0 z-10 grid place-items-center text-center font-medium text-text-secondary">
          <span class="rounded-lg border border-border-200 bg-bg-0 px-3 py-2 shadow-sm">Memuat artikel terbit…</span>
        </p>
        <ul aria-label="Hasil pencarian artikel terbit" :aria-busy="isPlaceholderData" :class="{ 'opacity-40': isPlaceholderData }" class="divide-y divide-border-200 rounded-lg border border-border-200">
          <li v-for="article in data.items" :key="article.id" class="min-w-0">
            <button
              type="button" :aria-pressed="selected?.id === article.id" :disabled="isPlaceholderData"
              class="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500"
              :class="selected?.id === article.id ? 'bg-primary-50 text-primary-700' : 'text-text-secondary hover:bg-primary-50'"
              @click="selectArticle(article)"
            >
              <span class="min-w-0 [overflow-wrap:anywhere]">
                <span class="block font-medium">{{ article.title }}</span>
                <span class="block text-[11px] text-text-tertiary">{{ article.slug }}</span>
              </span>
              <span v-if="selected?.id === article.id" aria-hidden="true" class="shrink-0 text-[11px] font-semibold">Terpilih</span>
            </button>
          </li>
        </ul>
      </div>
      <nav v-if="page > 1 || (data?.pagination.totalPages ?? 0) > 1" aria-label="Halaman pilihan artikel" class="flex flex-wrap items-center gap-2">
        <button type="button" :class="button" :aria-disabled="!canGoBack" class="aria-disabled:opacity-50" @click="changePage(-1)">Sebelumnya</button>
        <span class="text-[11px] text-text-tertiary" aria-live="polite">Hal. {{ page }}<template v-if="data"> / {{ Math.max(1, data.pagination.totalPages) }}</template></span>
        <button type="button" :class="button" :aria-disabled="!canGoNext" class="aria-disabled:opacity-50" @click="changePage(1)">Berikutnya</button>
      </nav>
    </fieldset>

    <p v-if="submitError" ref="saveNotice" role="alert" tabindex="-1" class="text-primary-700">{{ submitError }}</p>
    <div class="flex flex-wrap justify-end gap-2">
      <button v-if="accessLost" type="button" :class="button" :disabled="isLoggingOut" @click="logout()">Masuk kembali</button>
      <button type="button" :class="button" :disabled="saving" @click="emit('cancel')">{{ missing ? 'Tutup' : 'Batal' }}</button>
      <button type="submit" :class="button" class="border-primary-500 bg-primary-500 text-white" :disabled="saving || missing || accessLost">
        {{ saving ? 'Menyimpan…' : 'Simpan keyword' }}
      </button>
    </div>
  </form>
</template>