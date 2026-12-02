<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { getArticle, getCmsDraft } from '~/services/api/articles'
import type { ArticleDraft, PublishedArticle } from '#shared/types/article'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Edit artikel | ETH Cargo CMS' })

const route = useRoute()
const { $api } = useNuxtApp()
const slug = computed(() => String(route.params.slug))
const isDraftRoute = computed(() => route.query.draft === '1')

const { data: article, error, isPending } = useQuery<PublishedArticle | ArticleDraft>({
  queryKey: computed(() => isDraftRoute.value ? ['articles', 'draft', slug.value] : ['articles', 'detail', slug.value]),
  queryFn: () => isDraftRoute.value ? getCmsDraft($api, slug.value) : getArticle($api, slug.value),
})

</script>

<template>
  <p v-if="isPending" class="text-[12px] text-text-tertiary">Memuat artikel...</p>
  <div v-else-if="error || !article" class="px-5 py-12 text-center">
    <h1 class="text-[16px] font-semibold text-text-secondary">Artikel tidak dapat dimuat</h1>
    <NuxtLink to="/articles" class="mt-4 inline-block text-[12px] font-medium text-primary-500 hover:underline">Kembali ke daftar artikel</NuxtLink>
  </div>
  <div v-else-if="isDraftRoute && 'version' in article">
    <CmsArticleForm mode="draft" :draft="article" />
  </div>
  <div v-else-if="'bodyHtml' in article">
    <CmsArticleForm mode="edit" :initial="article" />
  </div>
</template>
