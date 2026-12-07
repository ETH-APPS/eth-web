<script setup lang="ts">
import { generalTermsSlug, getPolicyContent, policies } from '~/constants/policyDocuments'

definePageMeta({
  layout: 'marketing',
  validate: route => policies.some(policy => policy.slug === route.params.slug),
})

const route = useRoute()
const slug = computed(() => String(route.params.slug))
const title = computed(() => slug.value === generalTermsSlug
  ? 'Syarat & Ketentuan Layanan | ETH Cargo'
  : `${policies.find(policy => policy.slug === slug.value)?.title} | ETH Cargo`)
const content = computed(() => getPolicyContent(slug.value))
const description = computed(() => content.value?.description)

useSeoMeta({
  title,
  description,
  ogTitle: title,
  ogDescription: description,
  ogType: 'website',
  robots: () => content.value ? undefined : 'noindex, follow',
})

useHead(() => ({
  meta: slug.value === generalTermsSlug ? [{ name: 'keywords', content: 'syarat dan ketentuan eth cargo' }] : [],
}))
</script>

<template>
  <MarketingSectionsPolicyDocument :slug="slug" />
</template>