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

const activeTag = computed(() => {
  const tag = route.query.tag
  return Array.isArray(tag) ? String(tag[0] ?? '') : String(tag ?? '')
})

useSeoMeta({
  title: () => activeTag.value
    ? `Artikel ${activeTag.value} | ETH Cargo`
    : 'Tag Artikel | ETH Cargo',
  description: () => activeTag.value
    ? `Temukan artikel ETH Cargo dengan tag ${activeTag.value}.`
    : 'Jelajahi artikel ETH Cargo berdasarkan topik logistik, impor, ekspor, dan pengiriman internasional.',
  robots: 'noindex, follow',
})
</script>

<template>
  <div>
    <MarketingBlogDataState :pending="isPending" :error="error" @retry="refetch()" />
    <MarketingBlogAllArticles
      v-if="!isPending && !error"
      variant="tag-results"
      :articles="allArticles"
      :initial-tag="activeTag"
      :per-page="12"
    />
  </div>
</template>
