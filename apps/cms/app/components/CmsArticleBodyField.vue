<script setup lang="ts">
import type { ArticleBodyImageDraft } from '~/types/article'

defineProps<{ guide?: boolean; error?: string }>()
const bodyHtml = defineModel<string>({ required: true })
const bodyImages = defineModel<ArticleBodyImageDraft[]>('images', { default: () => [] })
</script>

<template>
  <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="article-body-title">
    <div class="border-b border-border-200 px-5 py-5 sm:px-6">
      <h2 id="article-body-title" class="text-[16px] font-semibold text-primary-500">{{ guide ? 'Isi panduan' : 'Isi artikel' }}</h2>
      <p class="mt-1 text-[11px] text-text-disable">{{ guide ? 'Gunakan paragraf, heading, tautan, dan tombol perataan. Pilih Anchor H2/H3 untuk mengatur ID dan label daftar isi; pertahankan ID lama agar tautan tetap berfungsi.' : 'Gunakan paragraf, heading, tautan, dan tombol perataan untuk menyusun isi artikel.' }}</p>
    </div>
    <CmsArticleEditor v-model="bodyHtml" v-model:images="bodyImages" :guide="guide" />
    <p v-if="error" class="border-t border-border-200 px-5 py-2 text-[11px] text-error-600">{{ error }}</p>
  </section>
</template>
