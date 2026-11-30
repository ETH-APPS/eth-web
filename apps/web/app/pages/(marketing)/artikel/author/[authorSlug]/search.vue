<script setup lang="ts">
import { articleCard } from '~/utils/articlePresentation'

definePageMeta({
  layout: 'marketing',
})

const route = useRoute()
const catalog = useAllBlogArticles()
const { isPending, error, refetch } = catalog
try {
  await catalog.suspense()
  if (catalog.error.value)
    throw catalog.error.value
}
catch (cause) {
  throw createError({ statusCode: 502, statusMessage: 'Artikel belum dapat dimuat', cause })
}

const authorSlug = computed(() => String(route.params.authorSlug ?? ''))
const authorArticles = computed(() => (catalog.data.value ?? []).filter(article => article.author.slug === authorSlug.value))
const allArticles = computed(() => authorArticles.value.map(articleCard))
const authorName = computed(() => authorArticles.value[0]?.author.name ?? '')
const authorSearchTo = computed(() => `/artikel/author/${encodeURIComponent(authorSlug.value)}/search`)

const searchQuery = computed(() => {
  const query = route.query.q
  return Array.isArray(query) ? String(query[0] ?? '') : String(query ?? '')
})

const activeTopic = computed(() => {
  const topic = route.query.topic
  return Array.isArray(topic) ? String(topic[0] ?? '') : String(topic ?? '')
})

useSeoMeta({
  title: () => searchQuery.value
    ? `Hasil Pencarian “${searchQuery.value}” oleh ${authorName.value} | ETH Cargo`
    : `Pencarian Artikel ${authorName.value} | ETH Cargo`,
  description: () => searchQuery.value
    ? `Temukan artikel ${authorName.value} yang berkaitan dengan ${searchQuery.value}.`
    : `Cari artikel yang ditulis oleh ${authorName.value}.`,
  robots: 'noindex, follow',
})
</script>

<template>
  <div>
    <MarketingBlogDataState :pending="isPending" :error="error" @retry="refetch()" />
    <MarketingBlogAllArticles
      v-if="!isPending && !error"
      variant="author-search"
      :author-name="authorName"
      :author-search-to="authorSearchTo"
      :articles="allArticles"
      :initial-search="searchQuery"
      :initial-topic="activeTopic"
      :per-page="12"
    />
  </div>
</template>
