<script setup lang="ts">
definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Perubahan terbaru | ETH Cargo CMS' })

const page = useCmsDashboardPage()
const { data, isPending, isFetching, isError, refetch } = useCmsDashboardChanges(page)
</script>

<template>
  <CmsDashboardListing title="Semua perubahan konten">
    <CmsDashboardQueryState :pending="isPending" :fetching="isFetching" :failed="isError" @retry="refetch()">
      <template v-if="data">
        <CmsDashboardChanges :items="data.items" />
        <CmsDashboardPagination :pagination="data.pagination" path="/dashboard/changes" />
      </template>
    </CmsDashboardQueryState>
  </CmsDashboardListing>
</template>