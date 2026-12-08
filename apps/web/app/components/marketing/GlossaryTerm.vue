<script setup lang="ts">
import { ArrowUpRight, FileText } from 'lucide-vue-next'
import type { GlossaryEntry } from '#shared/types/glossary'

defineProps<{ entry: GlossaryEntry, compact?: boolean }>()
const NuxtLink = resolveComponent('NuxtLink')
</script>

<template>
  <li :data-glossary-entry="entry.id" class="min-w-0">
    <component
      :is="entry.article ? NuxtLink : 'span'"
      v-bind="entry.article ? { to: `/artikel/${encodeURIComponent(entry.article.slug)}`, noPrefetch: true } : {}"
      class="flex w-full items-start gap-3 text-left text-[16px] leading-[1.45] text-text-secondary"
      :class="entry.article && 'group min-h-11 rounded hover:text-primary-500 focus-visible:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:min-h-0'"
    >
      <FileText :size="18" :stroke-width="1.7" aria-hidden="true" class="mt-[3px] shrink-0 text-text-tertiary group-hover:text-primary-500 group-focus-visible:text-primary-500" :class="compact && 'lg:size-[14px]'" />
      <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{{ entry.keyword }}</span>
      <ArrowUpRight v-if="entry.article" :size="16" aria-hidden="true" class="mt-[3px] hidden shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 lg:block" />
    </component>
  </li>
</template>