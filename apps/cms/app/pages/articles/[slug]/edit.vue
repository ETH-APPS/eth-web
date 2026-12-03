<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { getArticle, getCmsArticle, getCmsDraft } from '~/services/api/articles'
import type { ArticleDraft, CmsArticleDetail, PublishedArticle } from '#shared/types/article'

definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Edit artikel | ETH Cargo CMS' })

const route = useRoute()
const { $api } = useNuxtApp()
const slug = computed(() => String(route.params.slug))
const isDraftRoute = computed(() => route.query.draft === '1')
const isPrivateRoute = computed(() => route.query.cms === '1')

const { data: article, error, isPending } = useQuery<PublishedArticle | CmsArticleDetail | ArticleDraft>({
  queryKey: computed(() => ['articles', isDraftRoute.value ? 'draft' : isPrivateRoute.value ? 'cms-detail' : 'detail', slug.value]),
  queryFn: () => isDraftRoute.value ? getCmsDraft($api, slug.value) : isPrivateRoute.value ? getCmsArticle($api, slug.value) : getArticle($api, slug.value),
  retry: false,
  // Mid-edit refreshes are explicit so a background failure cannot unmount the form.
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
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
    <CmsArticleForm :key="article.id" mode="edit" :initial="article" :initial-scheduled="'status' in article && article.status === 'SCHEDULED'" />
  </div>
</template>
