<script setup lang="ts">
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Funnel, Search, Tags } from 'lucide-vue-next'

interface Article {
  id: string
  title: string
  releaseDate: string
  tags: readonly string[]
  image: string
  imageAlt: string
  to?: string
}

const props = withDefaults(defineProps<{
  articles: readonly Article[]
  perPage?: number
  initialPage?: number
  variant?: 'directory' | 'search-results' | 'tag-results' | 'author' | 'author-search'
  initialSearch?: string
  initialTag?: string
  initialTopic?: string
  authorName?: string
  authorSearchTo?: string
  schemaListId?: string
}>(), {
  perPage: 12,
  initialPage: 1,
  variant: 'directory',
  initialSearch: '',
  initialTag: '',
  initialTopic: '',
  authorName: '',
  authorSearchTo: '',
})

type SortOption = 'newest' | 'oldest' | 'az' | 'za'

const sortOptions: { value: SortOption, label: string }[] = [
  { value: 'newest', label: 'Newest to Oldest' },
  { value: 'oldest', label: 'Oldest to Newest' },
  { value: 'az', label: 'A to Z' },
  { value: 'za', label: 'Z to A' },
]

const router = useRouter()
const route = useRoute()
const searchTerm = ref(props.initialSearch)
const submittedSearch = ref(props.initialSearch)
const selectedTopic = ref(props.initialTopic)
const selectedTags = ref<string[]>([])
const pendingTags = ref<string[]>([])
const currentPage = ref(props.initialPage)
const filterOpen = ref(false)
const tagOpen = ref(false)
const appliedSort = ref<SortOption>('newest')
const pendingSort = ref<SortOption>('newest')
const appliedTag = ref(props.initialTag)
const pendingTag = ref(props.initialTag)
const allArticlesSection = ref<HTMLElement>()
const dialogRef = ref<HTMLElement>()
let previousBodyOverflow = ''
const isSearchResults = computed(() => props.variant === 'search-results')
const isDirectory = computed(() => props.variant === 'directory')
const isTagResults = computed(() => props.variant === 'tag-results')
const isAuthor = computed(() => props.variant === 'author')
const isAuthorSearch = computed(() => props.variant === 'author-search')
const isAuthorView = computed(() => isAuthor.value || isAuthorSearch.value)
const headingTag = computed(() => props.variant === 'directory' ? 'h2' : 'h1')

const availableTags = computed(() => (
  [...new Set(props.articles.flatMap(article => article.tags))].sort()
))

const searchMatchedArticles = computed(() => {
  const rawQuery = props.variant === 'directory' || isAuthor.value
    ? ''
    : (isAuthorSearch.value ? submittedSearch.value : searchTerm.value).trim().toLocaleLowerCase('id-ID')
  const queries = rawQuery === 'ekspor'
    ? ['ekspor', 'export']
    : rawQuery === 'impor' ? ['impor', 'import'] : [rawQuery]

  return props.articles.filter((article) => (
    !rawQuery
    || queries.some(query => article.title.toLocaleLowerCase('id-ID').includes(query)
      || article.tags.some(tag => tag.toLocaleLowerCase('id-ID').includes(query)))
  ))
})

const availableTopics = computed(() => {
  const counts = new Map<string, number>()

  for (const article of searchMatchedArticles.value) {
    for (const tag of article.tags)
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }

  return [...counts].sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0], 'id-ID')).slice(0, 3)
})

function topicLabel(topic: string) {
  return ({ Export: 'Ekspor', Import: 'Impor', Customs: 'Kepabeanan' } as Record<string, string>)[topic] ?? topic
}

const filteredArticles = computed(() => {
  return searchMatchedArticles.value.filter((article) => {
    const activeTags = isTagResults.value
      ? appliedTag.value ? [appliedTag.value] : []
      : selectedTags.value
    const matchesTags = activeTags.length === 0
      || activeTags.every(tag => article.tags.includes(tag))

    const matchesTopic = !isAuthorSearch.value || !selectedTopic.value || article.tags.includes(selectedTopic.value)

    return matchesTags && matchesTopic
  })
})

const sortedArticles = computed(() => {
  const articles = [...filteredArticles.value]

  if (appliedSort.value === 'oldest')
    return articles.reverse()

  if (appliedSort.value === 'az')
    return articles.sort((first, second) => first.title.localeCompare(second.title, 'id-ID'))

  if (appliedSort.value === 'za')
    return articles.sort((first, second) => second.title.localeCompare(first.title, 'id-ID'))

  return articles
})

const totalPages = computed(() => Math.max(1, Math.ceil(sortedArticles.value.length / props.perPage)))

const visibleArticles = computed(() => {
  const start = (currentPage.value - 1) * props.perPage
  return sortedArticles.value.slice(start, start + props.perPage)
})

useHead(() => ({
  script: props.schemaListId ? [{
    key: 'blog-article-list-schema',
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      '@id': props.schemaListId,
      name: 'All Article',
      // The full filtered count; only the current page's items are described.
      numberOfItems: sortedArticles.value.length,
      itemListElement: visibleArticles.value.map((article, index) => ({
        '@type': 'ListItem',
        position: (currentPage.value - 1) * props.perPage + index + 1,
        name: article.title,
        url: new URL(
          article.to?.startsWith('/') ? article.to : `/artikel/${article.id}`,
          props.schemaListId,
        ).href,
      })),
    }).replace(/</g, '\\u003c'),
  }] : [],
}))

const sortLabel = computed(() => sortOptions.find(option => option.value === appliedSort.value)?.label ?? '')

const paginationItems = computed<(number | string)[]>(() => {
  const total = totalPages.value
  const current = currentPage.value

  if (total <= 7)
    return Array.from({ length: total }, (_, index) => index + 1)

  if (current <= 4)
    return [1, 2, 3, 4, 5, 'ellipsis-right', total]

  if (current >= total - 3)
    return [1, 'ellipsis-left', total - 4, total - 3, total - 2, total - 1, total]

  return [1, 'ellipsis-left', current - 1, current, current + 1, 'ellipsis-right', total]
})

function setPage(page: number) {
  const nextPage = Math.min(Math.max(page, 1), totalPages.value)

  if (nextPage === currentPage.value)
    return

  currentPage.value = nextPage

  scrollToArticles()
}

function scrollToArticles() {
  nextTick(() => {
    allArticlesSection.value?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    })
  })
}

function directoryPageLink(page: number) {
  return {
    path: '/artikel',
    query: { ...route.query, page: page > 1 ? String(page) : undefined },
    hash: '#all-articles',
  }
}

function resetDirectoryFilter() {
  pendingTags.value = []
  selectedTags.value = []
  filterOpen.value = false
}

function applyDirectoryFilter() {
  selectedTags.value = [...pendingTags.value]
  filterOpen.value = false
}

function submitSearch() {
  const query = searchTerm.value.trim()

  if (!query)
    return

  if (isAuthorView.value) {
    navigateTo({ path: props.authorSearchTo, query: { q: query } })
    return
  }

  navigateTo({
    path: '/artikel/search',
    query: { q: query },
  })
}

function setTopic(topic: string) {
  selectedTopic.value = topic
  currentPage.value = 1
  router.replace({
    path: props.authorSearchTo,
    query: {
      q: submittedSearch.value || undefined,
      topic: topic || undefined,
    },
  })
}

function openFilter() {
  pendingSort.value = appliedSort.value
  pendingTags.value = [...selectedTags.value]
  filterOpen.value = !filterOpen.value
  tagOpen.value = false
}

function openTagFilter() {
  pendingTag.value = appliedTag.value
  tagOpen.value = !tagOpen.value
  filterOpen.value = false
}

function applySort() {
  appliedSort.value = pendingSort.value
  currentPage.value = 1
  filterOpen.value = false
}

function resetSort() {
  pendingSort.value = 'newest'
  appliedSort.value = 'newest'
  currentPage.value = 1
  filterOpen.value = false
}

function applyTag() {
  appliedTag.value = pendingTag.value
  currentPage.value = 1
  tagOpen.value = false

  router.replace({
    path: '/artikel/tags',
    query: appliedTag.value ? { tag: appliedTag.value } : undefined,
  })
}

function resetTag() {
  pendingTag.value = ''
  appliedTag.value = ''
  currentPage.value = 1
  tagOpen.value = false
  router.replace('/artikel/tags')
}

function goToTag(tag: string) {
  router.push({
    path: '/artikel/tags',
    query: { tag },
  })
}

function closeDialogs() {
  filterOpen.value = false
  tagOpen.value = false
}

function handleDialogKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && (filterOpen.value || tagOpen.value))
    closeDialogs()
}

watch([filterOpen, tagOpen], async ([filter, tag]) => {
  if (!import.meta.client)
    return

  if (filter || tag) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    await nextTick()
    dialogRef.value?.focus()
  }
  else {
    document.body.style.overflow = previousBodyOverflow
  }
})

watch([searchTerm, () => selectedTags.value.join('|'), appliedSort, appliedTag], () => {
  currentPage.value = 1
  if (isDirectory.value && route.query.page !== undefined)
    router.replace({ path: '/artikel', query: { ...route.query, page: undefined } })
})

watch(() => props.initialPage, (value) => {
  currentPage.value = value
})

watch(() => props.initialSearch, (value) => {
  searchTerm.value = value
  submittedSearch.value = value
  currentPage.value = 1
})

watch(() => props.initialTopic, (value) => {
  selectedTopic.value = value
  currentPage.value = 1
})

watch(() => props.initialTag, (value) => {
  appliedTag.value = value
  pendingTag.value = value
})

watch(totalPages, (total) => {
  if (currentPage.value > total)
    currentPage.value = total
})

onMounted(() => {
  document.addEventListener('keydown', handleDialogKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleDialogKeydown)
  document.body.style.overflow = previousBodyOverflow
})
</script>

<template>
  <section
    id="all-articles"
    ref="allArticlesSection"
    aria-labelledby="all-articles-title"
    class="scroll-mt-20 bg-bg-0"
    :class="isAuthorView ? 'pb-14 pt-4 lg:pt-4' : 'py-14 sm:py-16 lg:py-20'"
  >
    <div
      v-if="filterOpen || tagOpen"
      class="fixed inset-0 z-[100] bg-black/50 backdrop-blur-[2px]"
      aria-hidden="true"
      @click="closeDialogs"
    />
    <UiContainer>
      <div class="mx-auto max-w-[1080px]">
        <h2 v-if="isAuthorView" id="all-articles-title" class="sr-only">
          {{ isAuthorSearch ? 'Hasil pencarian artikel' : 'Artikel' }} oleh {{ props.authorName || 'penulis' }}
        </h2>
        <component
          v-if="!isAuthorView"
          :is="headingTag"
          id="all-articles-title"
          class="text-[28px] font-semibold text-primary-500"
        >
          {{ isTagResults ? 'Tags' : isSearchResults ? 'Search Result' : 'All Article' }}
        </component>

        <div class="flex items-center justify-between gap-4 sm:items-start" :class="isAuthorView ? '' : 'mt-5'">
          <form class="min-w-0 flex-1 sm:max-w-[360px]" role="search" @submit.prevent="submitSearch">
            <label class="relative block w-full">
              <span class="sr-only">Cari artikel</span>
              <Search
                :size="18"
                :stroke-width="1.7"
                class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-tertiary"
                aria-hidden="true"
              />
              <input
                v-model="searchTerm"
                type="search"
                :placeholder="isAuthorView ? 'Cari topik atau istilah (mis: CBM, FCL, Pajak)...' : 'Cari artikel'"
                class="h-11 w-full rounded-full border border-border-200 bg-bg-0 pl-11 pr-4 text-[14px] font-normal text-text-secondary outline-none transition-[border-color,box-shadow] placeholder:italic placeholder:text-text-tertiary focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
              >
            </label>
          </form>

          <div class="relative shrink-0 sm:self-start">
            <button
              type="button"
              :aria-label="isAuthorView ? 'Filter artikel penulis' : 'Filter Article'"
              :aria-expanded="filterOpen"
              :aria-controls="isSearchResults || isTagResults ? 'article-sort-panel' : 'article-filter-panel'"
              class="inline-flex size-11 items-center justify-center rounded-full bg-primary-500 text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:h-11 lg:w-auto lg:gap-2 lg:rounded-lg lg:bg-transparent lg:px-3 lg:text-[16px] lg:font-medium lg:text-primary-500 lg:hover:bg-primary-50"
              @click="isSearchResults || isTagResults ? openFilter() : filterOpen = !filterOpen"
            >
              <span class="hidden lg:inline">{{ isAuthorView ? 'Filter' : 'Filter Article' }}</span>
              <span
                v-if="!isSearchResults && !isTagResults && selectedTags.length"
                class="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full border border-primary-500 bg-white text-[10px] text-primary-500 lg:static lg:border-0 lg:bg-primary-500 lg:text-white"
              >
                {{ selectedTags.length }}
              </span>
              <Funnel :size="18" :stroke-width="1.8" aria-hidden="true" />
            </button>

            <div
              v-if="!isSearchResults && !isTagResults && filterOpen"
              id="article-filter-panel"
              ref="dialogRef"
              role="dialog"
              aria-modal="true"
              aria-labelledby="article-tag-filter-title"
              tabindex="-1"
              class="fixed left-1/2 top-1/2 z-[101] max-h-[calc(100dvh-2rem)] w-[min(380px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[18px] border border-border-200 bg-white p-5 shadow-xl outline-none sm:p-6"
            >
              <h2 id="article-tag-filter-title" class="text-[24px] font-semibold text-text-secondary lg:text-[13px]">
                Filter berdasarkan tag
              </h2>
              <div class="mt-4 h-px bg-border-200" />

              <div class="mt-4 max-h-[min(50dvh,320px)] space-y-1 overflow-y-auto">
                <label
                  v-for="tag in availableTags"
                  :key="tag"
                  class="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-[14px] font-medium transition-colors focus-within:outline-2 focus-within:outline-primary-500 lg:text-[11px] lg:font-normal"
                  :class="pendingTags.includes(tag) ? 'bg-primary-50 text-primary-500' : 'text-text-tertiary hover:bg-primary-50'"
                >
                  <input
                    v-model="pendingTags"
                    type="checkbox"
                    :value="tag"
                    class="sr-only"
                  >
                  <span>{{ tag }}</span>
                  <Check v-if="pendingTags.includes(tag)" :size="18" aria-hidden="true" />
                </label>
              </div>

              <div class="mt-5 grid grid-cols-2 gap-4">
                <button
                  type="button"
                  class="h-11 rounded-xl text-[14px] font-medium text-primary-500 transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:text-[11px]"
                  @click="resetDirectoryFilter"
                >
                  Reset
                </button>
                <button
                  type="button"
                  class="h-11 rounded-xl bg-primary-500 text-[14px] font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:text-[11px]"
                  @click="applyDirectoryFilter"
                >
                  Apply
                </button>
              </div>
            </div>

            <Transition
              enter-active-class="transition duration-150 ease-out"
              enter-from-class="opacity-0"
              enter-to-class="opacity-100"
              leave-active-class="transition duration-100 ease-in"
              leave-from-class="opacity-100"
              leave-to-class="opacity-0"
            >
              <div
                v-if="(isSearchResults || isTagResults) && filterOpen"
                id="article-sort-panel"
                ref="dialogRef"
                role="dialog"
                aria-modal="true"
                aria-labelledby="article-filter-title"
                tabindex="-1"
                class="fixed left-1/2 top-1/2 z-[101] max-h-[calc(100dvh-2rem)] w-[min(380px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[18px] border border-border-200 bg-white p-5 shadow-xl outline-none sm:p-6"
                @keydown.esc="filterOpen = false"
              >
                <h2 id="article-filter-title" class="text-[24px] font-semibold text-text-secondary">
                  Filter
                </h2>
                <div class="mt-4 h-px bg-border-200" />

                <fieldset class="mt-4 space-y-1">
                  <legend class="sr-only">
                    Urutkan artikel
                  </legend>
                  <label
                    v-for="option in sortOptions"
                    :key="option.value"
                    class="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors focus-within:outline-2 focus-within:outline-primary-500 lg:text-[15px] lg:font-normal"
                    :class="pendingSort === option.value ? 'text-primary-500' : 'text-text-tertiary hover:bg-primary-50'"
                  >
                    <input
                      v-model="pendingSort"
                      type="radio"
                      name="article-sort"
                      :value="option.value"
                      class="sr-only"
                    >
                    <span>{{ option.label }}</span>
                    <Check v-if="pendingSort === option.value" :size="18" aria-hidden="true" />
                  </label>
                </fieldset>

                <div class="mt-5 grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    class="h-11 rounded-xl text-[14px] font-medium text-primary-500 transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:text-[16px]"
                    @click="resetSort"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    class="h-11 rounded-xl bg-primary-500 text-[14px] font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:text-[16px]"
                    @click="applySort"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </Transition>

          </div>
        </div>

        <div
          class="mt-5 flex flex-wrap items-center gap-3 text-[14px] font-normal text-text-tertiary"
          :class="!isTagResults && !isSearchResults ? 'justify-between lg:justify-start' : ''"
        >
          <template v-if="isTagResults">
            <div class="relative">
              <button
                type="button"
                :aria-expanded="tagOpen"
                aria-controls="tag-filter-panel"
                class="inline-flex items-center gap-2 rounded-full bg-primary-500 px-3 py-1.5 font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                @click="openTagFilter"
              >
                <Tags :size="15" :stroke-width="2" aria-hidden="true" />
                {{ appliedTag || 'Semua Tag' }}
              </button>

              <Transition
                enter-active-class="transition duration-150 ease-out"
                enter-from-class="opacity-0"
                enter-to-class="opacity-100"
                leave-active-class="transition duration-100 ease-in"
                leave-from-class="opacity-100"
                leave-to-class="opacity-0"
              >
                <div
                  v-if="tagOpen"
                  id="tag-filter-panel"
                  ref="dialogRef"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="tag-filter-title"
                  tabindex="-1"
                  class="fixed left-1/2 top-1/2 z-[101] max-h-[calc(100dvh-2rem)] w-[min(380px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[18px] border border-border-200 bg-white p-5 shadow-xl outline-none sm:p-6"
                  @keydown.esc="tagOpen = false"
                >
                  <h2 id="tag-filter-title" class="text-[24px] font-semibold text-text-secondary">
                    Tag List
                  </h2>
                  <div class="mt-4 h-px bg-border-200" />

                  <div class="mt-4 max-h-[300px] space-y-1 overflow-y-auto pr-1">
                    <button
                      v-for="tag in availableTags"
                      :key="tag"
                      type="button"
                      class="flex min-h-11 w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium transition-colors lg:text-[15px] lg:font-normal"
                      :class="pendingTag === tag
                        ? 'bg-primary-50 text-primary-500 lg:font-medium'
                        : 'text-text-tertiary hover:bg-primary-50 hover:text-primary-500'"
                      @click="pendingTag = tag"
                    >
                      <span>{{ tag }}</span>
                      <Check
                        v-if="pendingTag === tag"
                        :size="18"
                        :stroke-width="2"
                        class="shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div class="mt-5 grid grid-cols-2 gap-4">
                    <button
                      type="button"
                      class="h-11 rounded-xl text-[14px] font-medium text-primary-500 transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:text-[16px]"
                      @click="resetTag"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      class="h-11 rounded-xl bg-primary-500 text-[14px] font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:text-[16px]"
                      @click="applyTag"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </Transition>
            </div>
            <span class="h-px w-5 bg-border-200" aria-hidden="true" />
            <span>Found {{ sortedArticles.length }} articles</span>
          </template>
          <template v-else-if="isSearchResults">
            <span>Hasil Pencarian <strong class="font-medium text-text-secondary">“{{ searchTerm || 'Semua Artikel' }}”</strong></span>
            <span class="h-px w-5 bg-border-200" aria-hidden="true" />
            <span>Found {{ sortedArticles.length }} articles</span>
          </template>
          <template v-else-if="isAuthorSearch">
            <div class="w-full">
              <p>Menampilkan hasil pencarian <strong class="font-medium italic text-text-secondary">“{{ submittedSearch || 'Semua Artikel' }}”</strong></p>
              <p class="mt-1">{{ sortedArticles.length }} artikel ditemukan</p>
            </div>
          </template>
          <template v-else>
            <span>{{ isAuthor ? `${sortedArticles.length} Artikel Diterbitkan` : `Total of ${sortedArticles.length} Articles` }}</span>
            <template v-if="!isAuthor">
              <span class="hidden h-px w-5 bg-border-200 lg:block" aria-hidden="true" />
              <span>{{ sortLabel }}</span>
            </template>
          </template>
        </div>

        <div
          v-if="visibleArticles.length"
          class="mt-6"
          :class="isAuthorSearch ? 'grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]' : ''"
        >
          <aside v-if="isAuthorSearch" aria-labelledby="author-topics-title" class="rounded-xl border border-border-200 bg-bg-0 p-4 shadow-[0_2px_5px_rgba(15,23,42,0.08)]">
            <h3 id="author-topics-title" class="text-[18px] font-semibold text-primary-500">
              Kategori Topik
            </h3>
            <ul class="mt-2 space-y-1">
              <li>
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center rounded-md px-2 text-left text-[14px] text-text-secondary transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                  :class="!selectedTopic ? 'bg-primary-50 text-primary-500' : ''"
                  :aria-pressed="!selectedTopic"
                  @click="setTopic('')"
                >
                  Semua topik
                </button>
              </li>
              <li v-for="(entry, index) in availableTopics" :key="entry[0]">
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-[14px] text-text-secondary transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                  :class="selectedTopic === entry[0] ? 'bg-primary-50 text-primary-500' : ''"
                  :aria-pressed="selectedTopic === entry[0]"
                  @click="setTopic(entry[0])"
                >
                  <span class="w-4 shrink-0 text-center">{{ index + 1 }}</span>
                  <span class="min-w-0 flex-1">{{ topicLabel(entry[0]) }}</span>
                  <ArrowUpRight v-if="selectedTopic === entry[0]" :size="16" aria-hidden="true" />
                </button>
              </li>
            </ul>
          </aside>

          <div class="grid min-w-0 gap-x-6 gap-y-8 sm:grid-cols-2" :class="isAuthorSearch ? '' : 'lg:grid-cols-3'">
            <article
              v-for="article in visibleArticles"
              :key="article.id"
              class="relative group flex min-w-0 flex-col overflow-hidden rounded-xl bg-white shadow-[0_2px_8px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            >
              <div class="aspect-[924/490] overflow-hidden bg-bg-200">
                <img
                  :src="article.image"
                  :alt="article.imageAlt"
                  class="size-full object-contain"
                >
              </div>

              <div class="flex min-h-[144px] flex-1 flex-col px-2.5 pb-3 pt-2.5">
                <h3 class="line-clamp-2 text-[15px] font-normal leading-6 text-text-secondary transition-colors group-hover:text-primary-500 group-has-[:focus-visible]:text-primary-500 lg:text-[16px]">
                  <NuxtLink
                    :to="article.to?.startsWith('/') ? article.to : `/artikel/${article.id}`"
                    class="after:absolute after:inset-0 after:z-10 after:rounded-xl focus-visible:outline-primary-500"
                  >
                    {{ article.title }}
                  </NuxtLink>
                </h3>

                <ul class="mt-3 flex flex-wrap gap-2" aria-label="Tag artikel">
                  <li
                    v-for="tag in article.tags.slice(0, 1)"
                    :key="tag"
                  >
                    <button
                      type="button"
                      class="relative z-20 rounded bg-bg-100 px-2 py-1 text-[12px] text-primary-500 transition-colors hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-500"
                      @click.prevent.stop="goToTag(tag)"
                    >
                      {{ tag }}
                    </button>
                  </li>
                </ul>

                <div class="mt-auto flex items-center justify-between gap-2 pt-3">
                  <time class="text-[12px] font-normal text-text-tertiary">
                    {{ article.releaseDate }}
                  </time>
                  <ArrowUpRight
                    :size="24"
                    :stroke-width="1.9"
                    class="shrink-0 text-primary-500 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </article>
          </div>
        </div>

        <div
          v-else
          class="mt-8 rounded-2xl border border-border-200 bg-bg-100 px-6 py-12 text-center"
        >
          <p class="text-[14px] font-medium text-text-secondary">
            Artikel tidak ditemukan.
          </p>
          <p class="mt-2 text-[12px] text-text-tertiary">
            Coba gunakan kata kunci atau filter yang berbeda.
          </p>
        </div>

        <nav
          v-if="sortedArticles.length > perPage"
          class="mt-12 flex items-center justify-center gap-1.5"
          aria-label="Pagination artikel"
        >
          <NuxtLink
            v-if="isDirectory && currentPage > 1"
            :to="directoryPageLink(currentPage - 1)"
            aria-current-value="false"
            aria-label="Halaman sebelumnya"
            class="flex items-center justify-center rounded-md text-primary-500 transition-colors hover:bg-primary-50"
            :class="isAuthorView ? 'size-11 lg:size-8' : 'size-8'"
          >
            <ChevronLeft :size="17" :stroke-width="1.8" aria-hidden="true" />
          </NuxtLink>
          <button
            v-else-if="!isDirectory"
            type="button"
            aria-label="Halaman sebelumnya"
            :disabled="currentPage === 1"
            class="flex items-center justify-center rounded-md text-primary-500 transition-colors hover:bg-primary-50 disabled:cursor-not-allowed disabled:text-border-300"
            :class="isAuthorView ? 'size-11 lg:size-8' : 'size-8'"
            @click="setPage(currentPage - 1)"
          >
            <ChevronLeft :size="17" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <span
            v-else
            aria-label="Halaman sebelumnya"
            aria-disabled="true"
            class="flex size-8 items-center justify-center rounded-md text-border-300"
          >
            <ChevronLeft :size="17" :stroke-width="1.8" aria-hidden="true" />
          </span>

          <span v-if="isAuthorView" class="px-3 text-[14px] text-text-secondary lg:hidden">
            Halaman {{ currentPage }} dari {{ totalPages }}
          </span>

          <template v-for="item in paginationItems" :key="item">
            <span
              v-if="typeof item === 'string'"
              class="size-8 items-center justify-center text-[12px] text-text-tertiary"
              :class="isAuthorView ? 'hidden lg:flex' : 'flex'"
              aria-hidden="true"
            >
              …
            </span>
            <NuxtLink
              v-else-if="isDirectory"
              :to="directoryPageLink(item)"
              :aria-current-value="currentPage === item ? 'page' : 'false'"
              :aria-label="`Halaman ${item}`"
              class="size-8 items-center justify-center rounded-md text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
              :class="[currentPage === item
                ? 'bg-primary-50 font-medium text-primary-500'
                : 'text-text-secondary hover:bg-bg-100', isAuthorView ? 'hidden lg:flex' : 'flex']"
            >
              {{ item }}
            </NuxtLink>
            <button
              v-else
              type="button"
              :aria-label="`Halaman ${item}`"
              :aria-current="currentPage === item ? 'page' : undefined"
              class="size-8 items-center justify-center rounded-md text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
              :class="[currentPage === item
                ? 'bg-primary-50 font-medium text-primary-500'
                : 'text-text-secondary hover:bg-bg-100', isAuthorView ? 'hidden lg:flex' : 'flex']"
              @click="setPage(item)"
            >
              {{ item }}
            </button>
          </template>

          <NuxtLink
            v-if="isDirectory && currentPage < totalPages"
            :to="directoryPageLink(currentPage + 1)"
            aria-current-value="false"
            aria-label="Halaman berikutnya"
            class="flex items-center justify-center rounded-md text-primary-500 transition-colors hover:bg-primary-50"
            :class="isAuthorView ? 'size-11 lg:size-8' : 'size-8'"
          >
            <ChevronRight :size="17" :stroke-width="1.8" aria-hidden="true" />
          </NuxtLink>
          <button
            v-else-if="!isDirectory"
            type="button"
            aria-label="Halaman berikutnya"
            :disabled="currentPage === totalPages"
            class="flex items-center justify-center rounded-md text-primary-500 transition-colors hover:bg-primary-50 disabled:cursor-not-allowed disabled:text-border-300"
            :class="isAuthorView ? 'size-11 lg:size-8' : 'size-8'"
            @click="setPage(currentPage + 1)"
          >
            <ChevronRight :size="17" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <span
            v-else
            aria-label="Halaman berikutnya"
            aria-disabled="true"
            class="flex size-8 items-center justify-center rounded-md text-border-300"
          >
            <ChevronRight :size="17" :stroke-width="1.8" aria-hidden="true" />
          </span>
        </nav>

        <div v-if="!isAuthorView" class="mt-16 text-center">
          <p class="mx-auto max-w-[680px] text-[12px] leading-relaxed text-text-tertiary">
            Temukan insight terbaru seputar ekspor, impor, dan pengiriman kargo untuk mendukung perkembangan bisnis Anda.
          </p>
          <NuxtLink
            to="/calculator"
            class="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-primary-500 px-5 text-[13px] font-medium text-white transition-[background-color,transform] hover:-translate-y-0.5 hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
          >
            <span>Get a Quote</span>
            <ArrowUpRight :size="16" :stroke-width="2" aria-hidden="true" />
          </NuxtLink>
        </div>
      </div>
    </UiContainer>
  </section>

</template>
