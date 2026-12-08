<script setup lang="ts">
import { ArrowUpRight, ChevronsDown, Search } from 'lucide-vue-next'
import type { GlossaryEntry } from '#shared/types/glossary'
import { glossaryLetters, glossaryLetterPath, glossaryLetterSlug } from '#shared/utils/glossary'

definePageMeta({
  layout: 'marketing',
  middleware: 'glossary-unavailable',
  key: route => route.path,
  validate: route => !route.params.letter || /^(?:[a-z]|other)$/.test(String(route.params.letter)),
})

const route = useRoute()
const router = useRouter()
const nuxtApp = useNuxtApp()
const slug = String(route.params.letter ?? '')
const activeLetter = glossaryLetters.find(letter => glossaryLetterSlug(letter) === slug)
const catalog = useGlossaryData()
const { data, isPending, isFetching, isError, isSuccess, initialFailure, retry } = catalog
const failed = computed(() => initialFailure.value || isError.value)
const missing = computed(() => isSuccess.value && Boolean(activeLetter) && !data.value?.some(entry => entry.letter === activeLetter))
const notFound = () => createError({ statusCode: 404, statusMessage: 'Huruf glosarium tidak ditemukan' })
const response = useRequestEvent()

onServerPrefetch(async () => {
  try {
    await catalog.suspense()
    if (!isSuccess.value) throw catalog.error.value
  }
  catch {
    initialFailure.value = true
    if (response) setResponseStatus(response, 502)
    return
  }
  if (missing.value) throw notFound()
})

if (import.meta.client) {
  watch(missing, value => {
    if (value) nuxtApp.runWithContext(() => showError(notFound()))
  }, { immediate: true })
}

const search = computed(() => {
  const q = route.query.q
  return String((Array.isArray(q) ? q[0] : q) ?? '').trim()
})
const input = ref(search.value)
const expanded = ref(new Set<string>())
watch(search, value => {
  input.value = value
  expanded.value.clear()
})

function withSearch(path: string) {
  return { path, query: search.value ? { q: search.value } : {} }
}

function submitSearch() {
  const q = input.value.trim()
  input.value = q
  return router.push({ path: route.path, query: q ? { q } : {} })
}

const byLetter = computed(() => {
  const groups = new Map<string, GlossaryEntry[]>()
  const needle = search.value.toLowerCase()
  for (const entry of data.value ?? []) {
    if (!entry.keyword.toLowerCase().includes(needle)) continue
    const terms = groups.get(entry.letter)
    if (terms) terms.push(entry)
    else groups.set(entry.letter, [entry])
  }
  return groups
})
const groups = computed(() => glossaryLetters.flatMap(letter => {
  const terms = byLetter.value.get(letter)
  return terms ? [{ letter, terms }] : []
}))
const terms = computed(() => activeLetter ? byLetter.value.get(activeLetter) ?? [] : [])
const count = computed(() => activeLetter ? terms.value.length : groups.value.reduce((sum, group) => sum + group.terms.length, 0))
const columns = computed(() => {
  const size = Math.ceil(terms.value.length / 3)
  return [0, 1, 2].map(index => terms.value.slice(index * size, (index + 1) * size))
})

function toggle(letter: string) {
  if (expanded.value.has(letter)) expanded.value.delete(letter)
  else expanded.value.add(letter)
}

const title = activeLetter ? `Glosarium Impor — ${activeLetter} | ETH Cargo` : 'Glosarium Istilah Impor dan Logistik | ETH Cargo'
const description = activeLetter
  ? `Telusuri istilah impor dan logistik untuk kelompok ${activeLetter} di glosarium ETH Cargo.`
  : 'Cari istilah impor dan logistik berdasarkan kata kunci atau abjad. Buka artikel terkait jika tersedia.'
const site = useRuntimeConfig().public.siteUrl || (import.meta.dev ? useRequestURL().origin : '')
const ready = computed(() => isSuccess.value && !missing.value && !failed.value)
useSeoMeta({
  title: () => failed.value ? 'Glosarium belum dapat dimuat | ETH Cargo' : title,
  description: () => ready.value ? description : undefined,
  ogTitle: () => ready.value ? title : undefined,
  ogDescription: () => ready.value ? description : undefined,
  ogType: () => ready.value ? 'website' : undefined,
  robots: () => Object.hasOwn(route.query, 'q') || failed.value ? 'noindex, follow' : undefined,
})
useHead(() => ({
  link: site && ready.value && !Object.hasOwn(route.query, 'q')
    ? [{ rel: 'canonical', href: new URL(activeLetter ? glossaryLetterPath(activeLetter) : '/glossary', site).href }]
    : [],
}))
</script>

<template>
  <section data-glossary class="bg-bg-0 pb-20 pt-10 lg:pt-16">
    <UiContainer>
      <header class="text-center">
        <NuxtLink v-if="activeLetter" :to="withSearch('/glossary')" class="inline-flex min-h-11 items-center text-[28px] font-semibold leading-tight text-primary-500 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2">
          <span class="sr-only">Semua istilah — </span>Glosarium
        </NuxtLink>
        <h1 v-else class="text-[28px] font-semibold leading-tight text-primary-500">Glosarium</h1>
        <p class="mx-auto mt-6 max-w-[800px] text-justify text-[16px] leading-[1.45] text-text-tertiary lg:mt-5 lg:text-center lg:leading-5">
          Temukan istilah seputar impor dan logistik berdasarkan kata kunci atau abjad. Jika tersedia, buka artikel terkait untuk membaca lebih lanjut.
        </p>

        <form role="search" class="relative mx-auto mt-6 w-full max-w-[460px] lg:mt-5" @submit.prevent="submitSearch">
          <label for="glossary-search" class="sr-only">Cari istilah glosarium</label>
          <button type="submit" aria-label="Cari istilah" class="absolute inset-y-0 left-0 grid min-w-11 place-items-center rounded-l-full text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2">
            <Search :size="18" :stroke-width="1.7" aria-hidden="true" />
          </button>
          <input id="glossary-search" v-model="input" type="search" placeholder="Cari istilah" class="h-12 w-full min-w-0 rounded-full border border-primary-300 bg-bg-0 pl-11 pr-5 text-[16px] text-text-secondary placeholder:text-text-disable focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:h-11">
        </form>
      </header>

      <nav aria-label="Navigasi huruf glosarium" class="mx-auto mt-6 grid max-w-[1000px] grid-cols-6 gap-y-1 text-center min-[385px]:grid-cols-7 sm:grid-cols-9 lg:mt-7 lg:flex lg:items-center lg:justify-between">
        <template v-for="letter in glossaryLetters" :key="letter">
          <NuxtLink v-if="ready && byLetter.has(letter)" :to="withSearch(glossaryLetterPath(letter))" no-prefetch :aria-current="letter === activeLetter ? 'page' : undefined" class="flex min-h-11 items-center justify-center text-[24px] font-semibold hover:text-primary-500 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:text-[22px]" :class="letter === activeLetter ? 'text-primary-500' : 'text-text-secondary'">
            {{ letter }}
          </NuxtLink>
          <span v-else :aria-current="letter === activeLetter ? 'page' : undefined" class="flex min-h-11 items-center justify-center text-[24px] font-semibold text-text-disable lg:text-[22px]" :class="letter === activeLetter && 'underline underline-offset-4'">{{ letter }}</span>
        </template>
      </nav>

      <h1 v-if="activeLetter" class="mt-10 border-b border-border-300 pb-3 text-[42px] font-semibold leading-none text-text-secondary lg:border-0 lg:pb-0 lg:text-primary-500">
        <span class="sr-only">Glosarium — </span>{{ activeLetter }}
      </h1>

      <p v-if="isFetching && (isPending || failed)" role="status" class="mt-10 text-center text-text-tertiary">Memuat glosarium…</p>
      <div v-else-if="failed" class="mt-12 rounded-2xl border border-border-200 bg-bg-100 px-6 py-12 text-center">
        <p role="alert" class="font-medium text-text-secondary">Glosarium belum dapat dimuat.</p>
        <button type="button" class="mt-2 min-h-11 rounded-lg px-4 font-medium text-primary-500 focus-visible:outline-2" @click="retry()">Coba lagi</button>
      </div>
      <template v-else-if="ready">
        <div role="status" class="mt-8 flex flex-wrap items-center justify-center gap-2 text-[14px] text-text-tertiary lg:justify-start lg:gap-4">
          <span>{{ search ? 'Hasil pencarian' : 'Total istilah' }}</span>
          <span v-if="search" class="min-w-0 font-semibold text-primary-500 [overflow-wrap:anywhere]">{{ search }}</span>
          <span>{{ count }} istilah</span>
        </div>

        <div v-if="count === 0" class="mt-12 rounded-2xl border border-border-200 bg-bg-100 px-6 py-12 text-center">
          <p class="text-[14px] font-medium text-text-secondary">{{ search && data?.length ? 'Istilah tidak ditemukan.' : 'Belum ada istilah di glosarium.' }}</p>
          <p v-if="search && data?.length" class="mt-2 text-[12px] text-text-tertiary">Coba gunakan kata kunci lain.</p>
        </div>
        <div v-else-if="activeLetter" class="mt-5 grid grid-cols-1 gap-y-8 lg:mt-6 lg:grid-cols-3 lg:gap-x-16">
          <ul v-for="(column, index) in columns" :key="index" class="min-w-0 space-y-8 lg:space-y-6">
            <MarketingGlossaryTerm v-for="entry in column" :key="entry.id" :entry="entry" compact />
          </ul>
        </div>
        <div v-else class="mt-10 grid grid-cols-1 items-start gap-y-10 lg:grid-cols-3 lg:gap-x-12">
          <section v-for="group in groups" :key="group.letter" class="min-w-0" :aria-labelledby="`glossary-title-${glossaryLetterSlug(group.letter)}`">
            <h2 :id="`glossary-title-${glossaryLetterSlug(group.letter)}`" class="border-b border-border-300 pb-3 text-[42px] font-semibold leading-none text-text-secondary lg:text-text-disable">{{ group.letter }}</h2>
            <ul class="mt-5 space-y-8">
              <MarketingGlossaryTerm v-for="entry in group.terms.slice(0, 5)" :key="entry.id" :entry="entry" />
            </ul>
            <div v-if="group.terms.length > 5" :id="`glossary-extra-${glossaryLetterSlug(group.letter)}`" :inert="!expanded.has(group.letter)" :aria-hidden="!expanded.has(group.letter)" class="grid transition-[grid-template-rows,opacity,margin-top] duration-300 ease-out motion-reduce:transition-none" :class="expanded.has(group.letter) ? 'mt-8 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'">
              <ul class="min-h-0 space-y-8 overflow-hidden">
                <MarketingGlossaryTerm v-for="entry in group.terms.slice(5)" :key="entry.id" :entry="entry" />
              </ul>
            </div>
            <button v-if="group.terms.length > 5" type="button" :aria-expanded="expanded.has(group.letter)" :aria-controls="`glossary-extra-${glossaryLetterSlug(group.letter)}`" class="mx-auto mt-5 flex min-h-11 items-center gap-2 rounded px-2 text-[16px] text-text-tertiary hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="toggle(group.letter)">
              <span>{{ expanded.has(group.letter) ? 'View less' : `View more (+${group.terms.length - 5})` }}</span>
              <ChevronsDown :size="16" aria-hidden="true" class="text-primary-500 transition-transform motion-reduce:transition-none" :class="expanded.has(group.letter) && 'rotate-180'" />
            </button>
          </section>
        </div>
      </template>

      <footer class="mt-16 text-center" :class="activeLetter && 'lg:mt-14 lg:border-t lg:border-border-200 lg:pt-8'">
        <p class="mx-auto max-w-[800px] text-[14px] leading-[1.6] text-text-tertiary">Butuh perkiraan biaya pengiriman? Coba kalkulator ongkir ETH Cargo.</p>
        <NuxtLink to="/calculator" class="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-500 px-5 text-[14px] font-medium text-bg-0 hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
          <span>Get a Quote</span>
          <ArrowUpRight :size="16" aria-hidden="true" />
        </NuxtLink>
      </footer>
    </UiContainer>
  </section>
</template>