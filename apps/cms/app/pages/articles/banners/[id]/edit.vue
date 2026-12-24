<script setup lang="ts">
definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Edit banner | ETH Cargo CMS' })
const route = useRoute()
const bannerId = computed(() => String(route.params.id))
</script>

<template>
  <CmsArticleBannerPage :key="bannerId" :banner-id="bannerId" />
</template>