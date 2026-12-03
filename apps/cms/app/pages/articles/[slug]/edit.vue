<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { getArticle, getCmsArticle, getCmsDraft } from '~/services/api/articles'
import type { ArticleDraft, CmsArticleDetail, PublishedArticle } from '#shared/types/article'

definePageMeta({ layout: 'dashboard', key: route => route.fullPath })
useHead({ title: 'Edit artikel | ETH Cargo CMS' })

const route = useRoute()
const { $api } = useNuxtApp()
const slug = computed(() => String(route.params.slug))
const isDraftRoute = computed(() => route.query.draft === '1')
const isPrivateRoute = computed(() => route.query.cms === '1')
const { openRevision, pendingArticleId, revisionError } = useArticleRevision()
const scheduledOnEntry = ref<boolean>()
const detailReady = ref(false)

const { data: article, error, isPending, isFetching } = useQuery<PublishedArticle | CmsArticleDetail | ArticleDraft>({
  queryKey: computed(() => ['articles', isDraftRoute.value ? 'draft' : isPrivateRoute.value ? 'cms-detail' : 'detail', slug.value]),
  queryFn: () => isDraftRoute.value ? getCmsDraft($api, slug.value) : isPrivateRoute.value ? getCmsArticle($api, slug.value) : getArticle($api, slug.value),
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
  <div v-else-if="isDraftRoute && 'version' in article">
    <CmsArticleForm :key="article.id" mode="draft" :draft="article" />
  </div>
  <div v-else-if="'bodyHtml' in article">
    <CmsArticleForm v-if="isPrivateRoute && scheduledOnEntry" :key="article.id" mode="edit" :initial="article" initial-scheduled />
    <section v-else class="mx-auto w-full max-w-2xl rounded-xl border border-border-200 bg-bg-0 p-5 sm:p-6" aria-labelledby="revision-entry-title">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-primary-500">Artikel terbit</p>
      <h1 id="revision-entry-title" class="mt-2 wrap-anywhere text-xl font-semibold text-text-secondary">{{ article.title }}</h1>
      <p class="mt-1 wrap-anywhere text-[12px] text-text-tertiary">/artikel/{{ article.slug }}</p>
      <p class="mt-4 text-[13px] text-text-secondary">Edit artikel ini lewat draft revisi. Versi publik tidak berubah sampai revisi diterbitkan.</p>
      <p v-if="revisionError" role="alert" class="mt-4 text-[12px] text-error-700">{{ revisionError }}</p>
      <div class="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" :disabled="!!pendingArticleId" :aria-busy="!!pendingArticleId" class="min-h-11 rounded-lg bg-primary-500 px-4 text-[12px] font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60" @click="openRevision(article.id)">
          {{ pendingArticleId ? 'Membuka draft revisi…' : 'Mulai/lanjutkan revisi' }}
        </button>
        <NuxtLink to="/articles" class="inline-flex min-h-11 items-center text-[12px] font-medium text-primary-500 hover:underline">Kembali ke daftar artikel</NuxtLink>
      </div>
    </section>
  </div>
</template>
