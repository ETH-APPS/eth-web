<script setup lang="ts">
import { dashboardControl } from '~/utils/dashboard'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Artikel terbaru | ETH Cargo CMS' })

const page = useCmsDashboardPage()
const { data, isPending, isFetching, isError, refetch } = useCmsDashboardArticles(page)
</script>

<template>
  <CmsDashboardListing title="Semua artikel dashboard">
    <p class="text-sm text-text-tertiary">Artikel dan draft baru dari semua penulis. Revisi tidak ditampilkan sebagai artikel terpisah.</p>
    <NuxtLink to="/articles" :class="dashboardControl" class="text-sm font-semibold text-primary-700 hover:underline">Buka manajemen artikel</NuxtLink>
    <CmsDashboardQueryState :pending="isPending" :fetching="isFetching" :failed="isError" @retry="refetch()">
      <template v-if="data">
        <CmsDashboardArticles :items="data.items" />
        <CmsDashboardPagination :pagination="data.pagination" path="/dashboard/articles" />
      </template>
    </CmsDashboardQueryState>
  </CmsDashboardListing>
</template>