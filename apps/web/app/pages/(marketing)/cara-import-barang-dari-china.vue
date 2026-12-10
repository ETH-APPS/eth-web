<script setup lang="ts">
import type { ApiEnvelope } from '#shared/types/api'
import type { PublishedImportGuide } from '#shared/types/import-guide'

definePageMeta({ layout: 'marketing' })

const event = useRequestEvent()
if (event) useResponseHeader('cache-control').value = 'no-store'
const { data, error } = await useFetch<ApiEnvelope<PublishedImportGuide>>('/api/pages/import-china-guide')
if (error.value || !data.value?.data) {
  const missing = error.value?.statusCode === 404
  throw createError({ statusCode: missing ? 404 : 502, statusMessage: missing ? 'Import guide not published' : 'Import guide unavailable', fatal: true })
}

const guide = data.value.data
const path = '/cara-import-barang-dari-china'
const siteUrl = useRuntimeConfig().public.siteUrl || (import.meta.dev ? useRequestURL().origin : 'https://ethcargoindo.com')
const homepage = new URL('/', siteUrl).href
const articleUrl = new URL(path, homepage).href

useHead({
  link: [{ key: 'canonical', rel: 'canonical', href: articleUrl }],
  meta: guide.seoKeywords.length ? [{ name: 'keywords', content: guide.seoKeywords.join(', ') }] : [],
})

useSeoMeta({
  title: guide.seoTitle,
  description: guide.seoDescription,
  ogTitle: guide.seoTitle,
  ogDescription: guide.seoDescription,
  ogType: 'article',
})
</script>

<template>
  <MarketingSectionsCompleteGuideContent :guide="guide" />
  <MarketingSectionsFaq
    v-if="guide.faq"
    :title="guide.faq.title"
    :content="guide.faq"
    section-id="complete-guide-faq"
    :default-open-index="guide.faq.items.length > 1 ? 1 : 0"
  >
    <template #answer="{ index }">
      <div class="guide-faq-answer min-w-0 wrap-anywhere text-[16px] font-normal leading-[1.55] text-text-secondary" v-html="guide.faq.items[index]?.answerHtml" />
    </template>
  </MarketingSectionsFaq>
</template>

<style scoped>
.guide-faq-answer :deep(ul) { list-style: disc; padding-inline-start: 1.25rem; }
.guide-faq-answer :deep(ol) { list-style: decimal; padding-inline-start: 1.25rem; }
.guide-faq-answer :deep(a) { color: var(--color-primary-500); text-decoration: underline; }
.guide-faq-answer :deep(* + *) { margin-block-start: .5rem; }
</style>