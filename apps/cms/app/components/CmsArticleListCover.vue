<script setup lang="ts">
import { Image } from 'lucide-vue-next'

const props = defineProps<{ url?: string, alt: string }>()
const failed = ref(false)
watch(() => props.url, () => { failed.value = false })
</script>

<template>
  <div class="article-cover flex h-14 w-[88px] shrink-0 items-center justify-center rounded-lg bg-bg-100 text-text-tertiary">
    <img v-if="url && !failed" :src="url" :alt="alt" width="88" height="56" class="size-full rounded-lg object-cover" @error="failed = true">
    <span v-else role="img" aria-label="Sampul tidak tersedia"><Image aria-hidden="true" class="size-5" /></span>
  </div>
</template>