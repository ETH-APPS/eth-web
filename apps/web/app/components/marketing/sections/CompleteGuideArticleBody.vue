<script setup lang="ts">
import { ArrowUpRight } from 'lucide-vue-next'
import type { ImportGuideAuthor } from '#shared/types/import-guide'
import { illustratedCtaBanners } from '~/constants/illustratedCtaBanners'

defineProps<{ html: string; author: ImportGuideAuthor | null }>()

const guideBanner = illustratedCtaBanners.completeGuide
</script>

<template>
  <div class="mt-6 space-y-8 text-[16px] leading-[1.65] text-text-secondary">
    <!-- Content received from the published, sanitized API snapshot. -->
    <div class="guide-rich-text wrap-anywhere" v-html="html" />

    <MarketingIllustratedCtaBanner v-bind="guideBanner" variant="compact" :image-top-offset="0" />

    <section v-if="author" aria-labelledby="complete-guide-author" class="rounded-[20px] border border-border-200 bg-bg-0 p-4 shadow-[0_2px_5px_rgba(15,23,42,0.08)] sm:p-6">
      <div class="grid grid-cols-[48px_minmax(0,1fr)] gap-3 lg:grid-cols-[76px_minmax(0,1fr)] lg:gap-6">
        <MarketingBlogAuthorAvatar :url="author.avatarUrl" :name="author.name" class="size-12 lg:size-[76px]" />
        <div class="min-w-0">
          <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div class="min-w-0">
              <h2 id="complete-guide-author" class="text-[20px] font-semibold leading-tight wrap-anywhere text-text-secondary lg:text-[26px]">{{ author.name }}</h2>
              <p class="mt-1 text-[14px] font-medium wrap-anywhere text-text-tertiary lg:text-[18px]">{{ author.jobTitle }}</p>
            </div>
            <NuxtLink :to="`/artikel/author/${encodeURIComponent(author.slug)}`" class="inline-flex min-h-11 items-center gap-2 text-[14px] font-medium text-primary-500 hover:text-primary-600 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
              Lihat Profil <ArrowUpRight :size="16" :stroke-width="2" aria-hidden="true" />
            </NuxtLink>
          </div>
          <p class="mt-3 text-[14px] leading-[1.4] wrap-anywhere text-text-secondary lg:mt-5 lg:text-[18px]">{{ author.bio }}</p>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.guide-rich-text > :deep(* + *) { margin-block-start: 2rem; }
.guide-rich-text :deep(:is(section, div:not(.guide-table)) > * + *) { margin-block-start: 1rem; }
.guide-rich-text :deep(section) { scroll-margin-top: 7rem; }
.guide-rich-text :deep(h2), .guide-rich-text :deep(h3) { color: var(--color-primary-500); font-weight: 600; }
.guide-rich-text :deep(h2) { font-size: 22px; }
.guide-rich-text :deep(h3) { font-size: 18px; }
.guide-rich-text :deep(#impor-satu-pintu > p:last-child) { color: var(--color-primary-500); font-weight: 500; }
.guide-rich-text :deep(:is(ul, ol)) { padding-inline-start: 1.5rem; }
.guide-rich-text :deep(ul) { list-style-type: disc; }
.guide-rich-text :deep(ol) { list-style-type: decimal; }
.guide-rich-text :deep(li + li) { margin-block-start: .25rem; }
.guide-rich-text :deep(a) { color: var(--color-primary-500); text-decoration: underline; }
.guide-rich-text :deep(.guide-table) { max-width: 100%; overflow-x: auto; border: 1px solid var(--color-border-200); border-radius: .75rem; }
.guide-rich-text :deep(.guide-table:focus-visible) { outline: 2px solid var(--color-primary-500); }
.guide-rich-text :deep(table) { width: 100%; min-width: 560px; border-collapse: collapse; text-align: left; font-size: 13px; }
.guide-rich-text :deep(thead) { background: var(--color-border-200); }
.guide-rich-text :deep(tbody tr + tr) { border-top: 1px solid var(--color-border-200); }
.guide-rich-text :deep(:is(th, td)) { padding: .5rem .75rem; }
.guide-rich-text :deep(th) { font-weight: 500; }
</style>
