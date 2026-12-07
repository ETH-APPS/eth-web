<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { getArticle, getCmsArticle, getCmsDraft, listCmsDrafts } from '~/services/api/articles'
import type { ArticleDraft, CmsArticleDetail, PublishedArticle } from '#shared/types/article'

definePageMeta({ layout: 'dashboard', key: route => route.fullPath })
useHead({ title: 'Edit artikel | ETH Cargo CMS' })

const route = useRoute()
const { $api } = useNuxtApp()
const slug = computed(() => String(route.params.slug))
const isDraftRoute = computed(() => route.query.draft === '1')
const isPrivateRoute = computed(() => route.query.cms === '1')
const isRevisionRoute = computed(() => route.query.revision === '1')
const scheduledOnEntry = ref<boolean>()
const detailReady = ref(false)

const { data: article, error, isPending, isFetching } = useQuery<PublishedArticle | CmsArticleDetail | ArticleDraft>({
  queryKey: computed(() => ['articles', isDraftRoute.value ? 'draft' : isRevisionRoute.value ? 'revision-editor' : isPrivateRoute.value ? 'cms-detail' : 'detail', slug.value]),
  queryFn: async () => {
    const id = slug.value
    if (isDraftRoute.value) return getCmsDraft($api, id)
    if (isRevisionRoute.value) {
      const live = await getCmsArticle($api, id)
      if (live.status !== 'PUBLISHED') throw new Error('Published article required')
      const drafts = await listCmsDrafts($api)
      const existing = drafts.find(draft => draft.articleId === id)
      return existing ? getCmsDraft($api, existing.id) : live
    }
    return isPrivateRoute.value ? getCmsArticle($api, id) : getArticle($api, id)
  },
  retry: false,
  refetchOnMount: 'always',
  // Mid-edit refreshes are explicit so a background failure cannot unmount the form.
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
})

// An old cached SCHEDULED status must not grant direct edit on a new visit.
// Once admitted, keep the open form mounted when it crosses the deadline.
watch([isFetching, article], ([fetching, data]) => {
  if (fetching || !data || error.value || detailReady.value) return
  if (isPrivateRoute.value && !isDraftRoute.value)
    scheduledOnEntry.value = 'status' in data && data.status === 'SCHEDULED'
  detailReady.value = true
}, { immediate: true })
</script>

<template>
  <p v-if="isPending || (!detailReady && isFetching)" role="status" class="text-[12px] text-text-tertiary">Memuat artikel...</p>
  <div v-else-if="error || !article" class="px-5 py-12 text-center">
    <h1 class="text-[16px] font-semibold text-text-secondary">Artikel tidak dapat dimuat</h1>
    <NuxtLink to="/articles" class="mt-4 inline-block text-[12px] font-medium text-primary-500 hover:underline">Kembali ke daftar artikel</NuxtLink>
  </div>
  <div v-else-if="'version' in article">
    <CmsArticleForm :key="article.id" mode="draft" :draft="article" />
  </div>
  <div v-else-if="'bodyHtml' in article">
    <CmsArticleForm v-if="isRevisionRoute" :key="article.id" mode="draft" :initial="article" />
    <CmsArticleForm v-else-if="isPrivateRoute && scheduledOnEntry" :key="article.id" mode="edit" :initial="article" initial-scheduled />
    <section v-else class="mx-auto w-full max-w-2xl rounded-xl border border-border-200 bg-bg-0 p-5 sm:p-6" aria-labelledby="revision-entry-title">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-primary-500">Artikel terbit</p>
      <h1 id="revision-entry-title" class="mt-2 wrap-anywhere text-xl font-semibold text-text-secondary">{{ article.title }}</h1>
      <p class="mt-1 wrap-anywhere text-[12px] text-text-tertiary">/artikel/{{ article.slug }}</p>
      <p class="mt-4 text-[13px] text-text-secondary">Edit artikel ini lewat draft revisi. Versi publik tidak berubah sampai revisi diterbitkan.</p>
      <div class="mt-5 flex flex-wrap items-center gap-3">
        <NuxtLink :to="`/articles/${article.id}/edit?revision=1`" class="inline-flex min-h-11 items-center rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
          Mulai/lanjutkan revisi
        </NuxtLink>
        <NuxtLink to="/articles" class="inline-flex min-h-11 items-center text-[12px] font-medium text-primary-500 hover:underline">Kembali ke daftar artikel</NuxtLink>
      </div>
    </section>
  </div>
</template>
