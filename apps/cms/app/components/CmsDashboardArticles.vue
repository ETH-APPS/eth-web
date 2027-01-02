<script setup lang="ts">
import { ArrowRight, FileText } from 'lucide-vue-next'
import type { DashboardArticle } from '#shared/types/dashboard'
import { dashboardControl, dashboardPanel } from '~/utils/dashboard'

defineProps<{ items: DashboardArticle[], preview?: boolean }>()
</script>

<template>
  <section :class="dashboardPanel" aria-labelledby="dashboard-articles-title">
    <header class="mb-3 flex flex-wrap items-center justify-between gap-x-4">
      <h2 id="dashboard-articles-title" class="flex items-center gap-2 text-base font-semibold sm:text-lg">
        <FileText class="size-5 shrink-0 text-primary-600" aria-hidden="true" /> Artikel terbaru
      </h2>
      <NuxtLink v-if="preview" to="/dashboard/articles" :class="dashboardControl" class="text-xs font-semibold text-primary-700 hover:underline">
        Lihat semua artikel <ArrowRight class="size-4" aria-hidden="true" />
      </NuxtLink>
    </header>
    <p v-if="!items.length" class="py-3 text-sm text-text-tertiary">Belum ada artikel atau draft baru di halaman ini.</p>
    <CmsArticleList v-else :articles="items" show-summary />
  </section>
</template>
