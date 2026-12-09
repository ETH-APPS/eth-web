<script setup lang="ts">
import { ArrowUpRight, FileText } from 'lucide-vue-next'
import type { GlossaryEntry } from '#shared/types/glossary'

defineProps<{ entry: GlossaryEntry, compact?: boolean }>()
</script>

<template>
  <li :data-glossary-entry="entry.id" class="min-w-0">
    <span
      class="flex w-full items-start gap-3 text-left text-[16px] leading-[1.45] text-text-secondary"
      :class="entry.article && 'group/term'"
    >
      <FileText :size="18" :stroke-width="1.7" aria-hidden="true" class="mt-[3px] shrink-0 text-text-tertiary group-has-[a:hover]/term:text-primary-500 group-has-[a:focus-visible]/term:text-primary-500" :class="compact && 'lg:size-[14px]'" />
      <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <NuxtLink
          v-if="entry.article"
          :to="`/artikel/${encodeURIComponent(entry.article.slug)}`"
          no-prefetch
          class="block min-h-11 w-fit min-w-11 max-w-full rounded hover:text-primary-500 focus-visible:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:min-h-0 lg:min-w-0"
        >{{ entry.keyword }}</NuxtLink>
        <template v-else>{{ entry.keyword }}</template>
      </span>
      <ArrowUpRight v-if="entry.article" :size="16" aria-hidden="true" class="mt-[3px] hidden shrink-0 text-primary-500 opacity-0 transition-opacity group-has-[a:hover]/term:opacity-100 group-has-[a:focus-visible]/term:opacity-100 lg:block" />
    </span>
  </li>
</template>