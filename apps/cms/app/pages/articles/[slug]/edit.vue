<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { getArticle } from '~/services/api/articles'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Edit artikel | ETH Cargo CMS' })

const route = useRoute()
const { $api } = useNuxtApp()
const slug = computed(() => String(route.params.slug))

const { data: article, error, isPending } = useQuery({
  queryKey: computed(() => ["articles", "detail", slug.value]),
  queryFn: () => getArticle($api, slug.value),
})
</script>

<template>
  <p v-if="isPending" class="text-[12px] text-text-tertiary">Memuat artikel...</p>
  <div v-else-if="error || !article" class="px-5 py-12 text-center">
    <h1 class="text-[16px] font-semibold text-text-secondary">Artikel tidak dapat dimuat</h1>
    <NuxtLink to="/articles" class="mt-4 inline-block text-[12px] font-medium text-primary-500 hover:underline">Kembali ke daftar artikel</NuxtLink>
  </div>
  <CmsArticleForm v-else mode="edit" :initial="article" />
</template>
