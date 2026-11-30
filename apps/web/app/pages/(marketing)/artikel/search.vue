<script setup lang="ts">
definePageMeta({
  layout: 'marketing',
})

const route = useRoute()
const catalog = useAllBlogArticles()
const { allArticles, isPending, error, refetch } = catalog
try {
  await catalog.suspense()
  if (catalog.error.value)
    throw catalog.error.value
}
catch (cause) {
  throw createError({ statusCode: 502, statusMessage: 'Artikel belum dapat dimuat', cause })
}

const searchQuery = computed(() => {
  const query = route.query.q
  return Array.isArray(query) ? String(query[0] ?? '') : String(query ?? '')
})

useSeoMeta({
  title: () => searchQuery.value
    ? `Hasil Pencarian “${searchQuery.value}” | ETH Cargo`
    : 'Pencarian Artikel | ETH Cargo',
  description: () => searchQuery.value
    ? `Temukan artikel ETH Cargo yang berkaitan dengan ${searchQuery.value}.`
    : 'Cari artikel dan insight terbaru seputar logistik, impor, ekspor, serta pengiriman internasional.',
  robots: 'noindex, follow',
})
</script>

<template>
  <div>
    <MarketingBlogDataState :pending="isPending" :error="error" @retry="refetch()" />
    <MarketingBlogAllArticles
      v-if="!isPending && !error"
      variant="search-results"
      :articles="allArticles"
      :initial-search="searchQuery"
      :per-page="12"
    />
  </div>
</template>
