<script setup lang="ts">
import type { DashboardPage } from '#shared/types/dashboard'
import { dashboardControl } from '~/utils/dashboard'

defineProps<{ pagination: DashboardPage<unknown>['pagination'], path: string }>()
</script>

<template>
  <nav v-if="pagination.page > 1 || pagination.totalPages > 1" aria-label="Halaman hasil dashboard" class="flex flex-wrap items-center gap-3 text-sm">
    <NuxtLink v-if="pagination.page > 1" :to="{ path, query: { page: pagination.page - 1 } }" :class="dashboardControl" class="border border-border-200 bg-bg-0 px-3 hover:text-primary-700">Sebelumnya</NuxtLink>
    <span class="text-text-tertiary">Halaman {{ pagination.page }}<template v-if="pagination.totalPages >= pagination.page"> dari {{ pagination.totalPages }}</template></span>
    <NuxtLink v-if="pagination.page < pagination.totalPages && pagination.page < 1_000_000" :to="{ path, query: { page: pagination.page + 1 } }" :class="dashboardControl" class="border border-border-200 bg-bg-0 px-3 hover:text-primary-700">Berikutnya</NuxtLink>
    <NuxtLink v-if="pagination.page > 1 && pagination.page > pagination.totalPages" :to="path" :class="dashboardControl" class="px-3 text-primary-700 hover:underline">Ke halaman pertama</NuxtLink>
  </nav>
</template>