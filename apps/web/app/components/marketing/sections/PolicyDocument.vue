<script setup lang="ts">
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-vue-next'
import { getPolicyContent, policies, policyDirectoryPath, policyNavigation, policyPath } from '~/constants/policyDocuments'

const props = defineProps<{ slug: string }>()

const searchQuery = ref('')
const isMobileTocOpen = ref(false)
const activeDocument = computed(() => policies.find(policy => policy.slug === props.slug))
const content = computed(() => getPolicyContent(props.slug))
const relatedDocuments = computed(() => policies.filter(policy => policy.slug !== props.slug).slice(0, 2))

watch(() => props.slug, () => {
  isMobileTocOpen.value = false
  searchQuery.value = ''
})

const filteredNavigation = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase('id')
  if (!query) return policyNavigation

  return policyNavigation
    .map(group => ({
      ...group,
      items: group.items.filter(item => item.title.toLocaleLowerCase('id').includes(query)),
    }))
    .filter(group => group.items.length > 0)
})

</script>

<template>
  <section class="bg-bg-0 pb-8 pt-0 sm:pb-10 sm:pt-0 lg:py-10">
    <UiContainer>
      <div class="hidden flex-col gap-5 pb-7 sm:flex-row sm:items-center sm:justify-between lg:flex">
        <nav aria-label="Breadcrumb" class="flex items-center gap-2 text-[10px] text-text-disable">
          <NuxtLink to="/">Beranda</NuxtLink>
          <ChevronRight :size="14" aria-hidden="true" />
          <NuxtLink :to="policyDirectoryPath">Kebijakan &amp; Ketentuan</NuxtLink>
          <ChevronRight :size="14" aria-hidden="true" />
          <span aria-current="page" class="font-medium text-primary-500">{{ activeDocument?.title }}</span>
        </nav>

        <label class="relative block w-full sm:max-w-[300px]">
          <span class="sr-only">Cari artikel panduan</span>
          <Search
            :size="19"
            :stroke-width="1.8"
            aria-hidden="true"
            class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text-disable"
          />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Cari artikel panduan"
            class="h-11 w-full rounded-full border border-border-200 bg-bg-0 pl-11 pr-4 text-[14px] text-text-secondary outline-none transition-[border-color,box-shadow] placeholder:italic placeholder:text-text-disable focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
          >
        </label>
      </div>

      <Transition
        enter-active-class="transition-opacity duration-200 ease-out"
        enter-from-class="opacity-0"
        enter-to-class="opacity-100"
        leave-active-class="transition-opacity duration-150 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <button
          v-if="isMobileTocOpen"
          type="button"
          aria-label="Tutup Table of Content"
          class="fixed inset-x-0 bottom-0 top-16 z-10 bg-white/30 backdrop-blur-[6px] lg:hidden"
          @click="isMobileTocOpen = false"
        />
      </Transition>

      <div class="sticky top-16 z-20 -mx-4 bg-bg-0 lg:hidden">
        <div
          class="border-b-2 transition-colors duration-200"
          :class="isMobileTocOpen ? 'border-border-200' : 'border-primary-500'"
        >
          <button
            type="button"
            class="flex min-h-12 w-full items-center justify-between gap-4 px-4 text-left text-[14px] font-semibold text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500"
            aria-controls="mobile-policy-toc"
            :aria-expanded="isMobileTocOpen"
            @click="isMobileTocOpen = !isMobileTocOpen"
          >
            <span>Kebijakan &amp; Ketentuan</span>
            <ChevronDown :size="20" class="shrink-0 transition-transform duration-200" :class="isMobileTocOpen ? 'rotate-180' : ''" aria-hidden="true" />
          </button>
        </div>

        <Transition
          enter-active-class="transition duration-200 ease-out"
          enter-from-class="-translate-y-2 opacity-0"
          enter-to-class="translate-y-0 opacity-100"
          leave-active-class="transition duration-150 ease-in"
          leave-from-class="translate-y-0 opacity-100"
          leave-to-class="-translate-y-2 opacity-0"
        >
          <nav
            v-show="isMobileTocOpen"
            id="mobile-policy-toc"
            aria-label="Kebijakan & Ketentuan"
            class="absolute inset-x-0 top-full max-h-[calc(100dvh-7rem)] overflow-y-auto bg-bg-0 px-4 pb-4 pt-3 shadow-[0_14px_28px_rgba(15,23,42,0.14)]"
          >
            <label class="relative block">
              <span class="sr-only">Cari kebijakan</span>
              <Search :size="18" aria-hidden="true" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-disable" />
              <input
                v-model="searchQuery"
                type="search"
                placeholder="Cari artikel"
                class="h-11 w-full rounded-full border border-border-200 bg-bg-0 pl-10 pr-4 text-[14px] text-text-secondary outline-none placeholder:italic placeholder:text-text-disable focus:border-primary-500"
              >
            </label>

            <div class="mt-3 h-px w-24 bg-border-200" aria-hidden="true" />

            <div v-if="filteredNavigation.length" class="mt-2">
              <div v-for="group in filteredNavigation" :key="group.label">
                <p class="mt-2 text-[14px] font-medium text-text-disable">{{ group.label }}</p>
                <ul class="space-y-1">
                  <li v-for="item in group.items" :key="item.slug">
                    <NuxtLink
                      :to="policyPath(item.slug)"
                      class="flex min-h-11 w-full items-center gap-3 rounded-lg px-1 text-left text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-primary-500"
                      :class="item.slug === slug ? 'font-medium text-primary-500' : 'text-text-secondary hover:text-primary-500'"
                      @click="isMobileTocOpen = false"
                    >
                      <span class="flex size-4 shrink-0 items-center justify-center">
                        <ArrowUpRight v-if="item.slug !== slug" :size="16" aria-hidden="true" />
                      </span>
                      <span>{{ item.title }}</span>
                    </NuxtLink>
                  </li>
                </ul>
                <div class="my-4 h-px w-24 bg-border-200" aria-hidden="true" />
              </div>
            </div>
            <p v-else class="mt-5 text-[14px] text-text-tertiary">Kebijakan tidak ditemukan.</p>

            <NuxtLink :to="policyDirectoryPath" class="mt-2 flex min-h-11 items-center gap-3 px-1 text-[14px] text-text-tertiary focus-visible:outline-2 focus-visible:outline-primary-500">
              <ArrowLeft :size="16" aria-hidden="true" />
              Kembali ke Kebijakan &amp; Ketentuan
            </NuxtLink>
          </nav>
        </Transition>
      </div>

      <div class="mt-6 grid items-start gap-6 lg:mt-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-8">
        <nav aria-labelledby="other-policies-title" class="hidden rounded-2xl border border-border-200 bg-bg-0 p-4 shadow-[0_6px_14px_rgba(15,23,42,0.09)] lg:sticky lg:top-28 lg:block">
          <h2 id="other-policies-title" class="mb-4 text-[16px] font-medium text-primary-700">
            Kebijakan &amp; Ketentuan
          </h2>

          <div v-if="filteredNavigation.length" class="space-y-4">
            <section
              v-for="group in filteredNavigation"
              :key="group.label"
              :aria-labelledby="`policy-group-${group.label.replaceAll(' ', '-').toLowerCase()}`"
            >
              <h3
                :id="`policy-group-${group.label.replaceAll(' ', '-').toLowerCase()}`"
                class="mb-2 text-[16px] font-medium text-text-disable"
              >
                {{ group.label }}
              </h3>
              <ul class="text-[12px] leading-[18px]">
                <li
                  v-for="item in group.items"
                  :key="item.slug"
                >
                  <NuxtLink
                    :to="policyPath(item.slug)"
                    class="group flex w-full items-center justify-between gap-3 py-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                    :class="item.slug === slug
                      ? 'font-medium text-primary-500'
                      : 'text-text-secondary hover:text-primary-500'"
                  >
                    <span>{{ item.title }}</span>
                    <ArrowRight
                      v-if="item.slug === slug"
                      :size="14"
                      aria-hidden="true"
                      class="shrink-0"
                    />
                  </NuxtLink>
                </li>
              </ul>
            </section>
          </div>

          <p v-else class="text-[12px] leading-5 text-text-tertiary">
            Kebijakan tidak ditemukan.
          </p>
        </nav>

        <article id="policy-document" aria-labelledby="policy-document-title" class="min-w-0 scroll-mt-28">
          <header v-if="activeDocument">
            <h1 id="policy-document-title" class="text-[32px] font-semibold leading-tight text-text-secondary lg:text-[36px]">
              {{ activeDocument.title }}
            </h1>
            <div v-if="content" class="mt-3 flex flex-wrap items-center gap-3 text-[16px] text-text-secondary">
              <span>Terakhir diupdate</span>
              <span class="h-px w-6 shrink-0 bg-border-300" aria-hidden="true" />
              <time :datetime="content.updatedAtIso">{{ content.updatedAt }}</time>
            </div>
          </header>

          <div v-if="content" class="mt-9 space-y-4 text-[14px] leading-[1.65] text-text-secondary">
            <p>{{ content.intro }}</p>
            <section v-for="(section, index) in content.sections" :key="section.title">
              <h2 class="text-[18px] leading-snug">{{ index + 1 }}. {{ section.title }}</h2>
              <ul class="mt-3 list-disc space-y-3 pl-5">
                <li v-for="item in section.items" :key="typeof item === 'string' ? item : item.label" class="wrap-break-word">
                  <template v-if="typeof item === 'string'">{{ item }}</template>
                  <template v-else><strong>{{ item.label }}:</strong> {{ item.text }}</template>
                </li>
              </ul>
            </section>
          </div>
          <p v-else class="mt-9 text-[14px] leading-[1.65] text-text-secondary">
            Dokumen ini belum tersedia. Silakan hubungi tim Marketing ETH Cargo untuk informasi lebih lanjut.
          </p>

          <footer
            class="mt-10 border-t border-border-200 pt-6"
          >
            <p class="text-left text-[16px] font-medium text-text-tertiary">
              Kebijakan &amp; Ketentuan Lain
            </p>
            <div class="mt-6 flex flex-col items-start gap-5 text-[14px] font-normal text-text-tertiary lg:grid lg:grid-cols-2 lg:items-stretch">
              <NuxtLink
                v-for="(policy, index) in relatedDocuments"
                :key="policy.slug"
                :to="policyPath(policy.slug)"
                class="group flex min-h-11 items-center gap-3 text-left transition-colors hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:min-h-0 lg:justify-between"
                :class="index === 1 ? 'lg:border-l lg:border-border-200 lg:pl-5' : ''"
              >
                <ArrowLeft v-if="index === 0" :size="17" aria-hidden="true" class="shrink-0" />
                <ArrowRight v-else :size="17" aria-hidden="true" class="shrink-0 lg:order-last" />
                <span>{{ policy.title }}</span>
              </NuxtLink>
            </div>
          </footer>
        </article>
      </div>
    </UiContainer>
  </section>
</template>
