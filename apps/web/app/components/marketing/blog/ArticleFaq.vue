<script setup lang="ts">
import type { ArticleFaq } from '#shared/types/article'

defineProps<{ faq: ArticleFaq }>()
</script>

<template>
  <MarketingSectionsFaq
    section-id="article-faq"
    compact
    :content="faq"
    :default-open-index="faq.items.length > 1 ? 1 : 0"
  >
    <template #heading="{ titleId }">
      <div class="article-prose">
        <h2 :id="titleId" class="text-primary-500">{{ faq.subtitle }}</h2>
        <p v-if="faq.description?.trim()" class="mt-3">
          {{ faq.description }}
        </p>
      </div>
    </template>
    <template #answer="{ index }">
      <!-- Only sanitized answer HTML from the public article detail API. -->
      <div
        class="article-faq-answer article-prose min-w-0"
        v-html="faq.items[index]?.answerHtml"
      />
    </template>
  </MarketingSectionsFaq>
</template>

<style scoped>
:global(#article-faq) { overflow-wrap: anywhere; }
.article-faq-answer :deep(:where(p, ul, ol) + :where(p, ul, ol)) { margin-block-start: 0.75rem; }
.article-faq-answer :deep(ul) { list-style: disc; padding-inline-start: 1.5rem; }
.article-faq-answer :deep(ol) { list-style: decimal; padding-inline-start: 1.5rem; }
.article-faq-answer :deep(li + li) { margin-block-start: 0.25rem; }
.article-faq-answer :deep(a) {
  color: var(--color-primary-500);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.article-faq-answer :deep(a:hover) { color: var(--color-primary-600); }
.article-faq-answer :deep(a:focus-visible) { outline: 2px solid var(--color-primary-500); }

@media (prefers-reduced-motion: reduce) {
  :global(#article-faq :where(article, h3 span, h3 svg, [id][aria-hidden])) {
    transition: none;
  }
}
</style>