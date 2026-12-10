<script setup lang="ts">
import { inputClass, labelClass } from '~/constants/article-form'
defineProps<{
  errors: { seoTitle?: string; seoDescription?: string; seoKeywords?: string }
  requiredForPublish?: boolean
}>()
const seoTitle = defineModel<string>('title', { required: true })
const seoDescription = defineModel<string>('description', { required: true })
const seoKeywordsInput = defineModel<string>('keywords', { required: true })
</script>

<template>
  <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="article-seo-title-heading">
    <h2 id="article-seo-title-heading" class="border-b border-border-200 px-5 py-5 text-[16px] font-semibold text-primary-500">SEO</h2>
    <div class="space-y-4 px-5 py-5">
      <p class="text-[11px] leading-relaxed text-text-disable">{{ requiredForPublish ? 'SEO Title dan SEO Description wajib diisi untuk menyimpan perubahan panduan.' : 'Optional metadata for search results. Leave blank to use the article title and summary.' }}</p>
      <div>
        <label for="article-seo-title" :class="labelClass">SEO Title <span v-if="requiredForPublish" class="text-primary-500">*</span></label>
        <input id="article-seo-title" v-model="seoTitle" type="text" maxlength="180" placeholder="Article title" :class="inputClass" :aria-invalid="!!errors.seoTitle" :aria-describedby="errors.seoTitle ? 'article-seo-title-error' : undefined">
        <p v-if="errors.seoTitle" id="article-seo-title-error" class="mt-1 text-[11px] text-error-600">{{ errors.seoTitle }}</p>
      </div>
      <div>
        <label for="article-seo-description" :class="labelClass">SEO Description <span v-if="requiredForPublish" class="text-primary-500">*</span></label>
        <textarea id="article-seo-description" v-model="seoDescription" rows="3" maxlength="320" placeholder="Article summary" :class="[inputClass, 'resize-y']" :aria-invalid="!!errors.seoDescription" :aria-describedby="errors.seoDescription ? 'article-seo-description-error' : undefined" />
        <p v-if="errors.seoDescription" id="article-seo-description-error" class="mt-1 text-[11px] text-error-600">{{ errors.seoDescription }}</p>
      </div>
      <div>
        <label for="article-seo-keywords" :class="labelClass">SEO Keywords</label>
        <textarea id="article-seo-keywords" v-model="seoKeywordsInput" rows="2" placeholder="cargo manifest, export documents" :class="[inputClass, 'resize-y']" :aria-invalid="!!errors.seoKeywords" :aria-describedby="errors.seoKeywords ? 'article-seo-keywords-help article-seo-keywords-error' : 'article-seo-keywords-help'" />
        <p id="article-seo-keywords-help" class="mt-1 text-[10px] text-text-disable">Separate keywords with commas. Up to 20 keywords, 100 characters each. Separate from article tags.</p>
        <p v-if="errors.seoKeywords" id="article-seo-keywords-error" class="mt-1 text-[11px] text-error-600">{{ errors.seoKeywords }}</p>
      </div>
      <slot />
    </div>
  </section>
</template>
