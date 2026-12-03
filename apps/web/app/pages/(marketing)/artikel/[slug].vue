<script setup lang="ts">
import axios from 'axios'
import { articleCard, formatArticleDate, prepareArticleContent } from '~/utils/articlePresentation'

definePageMeta({
  layout: 'marketing',
  key: route => String(route.params.slug),
})

const route = useRoute()
const detail = usePublishedArticle(() => String(route.params.slug ?? ''))
const { data: article, isPending, error, refetch } = detail
try {
  await detail.suspense()
  if (detail.error.value)
    throw detail.error.value
}
catch (cause) {
  const missing = axios.isAxiosError(cause) && cause.response?.status === 404
  throw createError({ statusCode: missing ? 404 : 502, statusMessage: missing ? 'Artikel tidak ditemukan' : 'Artikel belum dapat dimuat', cause })
}
const content = computed(() => prepareArticleContent(article.value?.bodyHtml ?? ''))
const catalog = useAllBlogArticles()
const siteUrl = useRuntimeConfig().public.siteUrl || (import.meta.dev ? useRequestURL().origin : '')

const relatedArticles = computed(() => {
  if (!article.value)
    return []

  return (catalog.data.value ?? [])
    .filter(candidate => candidate.slug !== article.value!.slug)
    .map(candidate => ({
      article: candidate,
      score: candidate.tags.filter(tag => article.value!.tags.some(current => current.id === tag.id)).length,
    }))
    .sort((first, second) => second.score - first.score || second.article.publishedAt.localeCompare(first.article.publishedAt))
    .slice(0, 3)
    .map(({ article: candidate }) => articleCard(candidate))
})

useSeoMeta({
  title: () => article.value ? article.value.seoTitle || `${article.value.title} | ETH Cargo` : 'Artikel | ETH Cargo',
  description: () => (article.value?.seoDescription || article.value?.metaDescription) ?? '',
  ogTitle: () => article.value ? article.value.seoTitle || `${article.value.title} | ETH Cargo` : 'Artikel | ETH Cargo',
  ogDescription: () => (article.value?.seoDescription || article.value?.metaDescription) ?? '',
  ogImage: () => article.value
    ? siteUrl ? new URL(article.value.cover.url, siteUrl).href : article.value.cover.url
    : '',
  ogType: 'article',
})

useHead(() => ({
  meta: article.value?.seoKeywords.length
    ? [{ name: 'keywords', content: article.value.seoKeywords.join(', ') }]
    : [],
}))

if (siteUrl) {
  const homepage = new URL('/', siteUrl).href

  useHead(() => {
    if (!article.value)
      return {}

    const articleUrl = new URL(`/artikel/${encodeURIComponent(article.value.slug)}`, homepage).href

    return {
      link: [{ rel: 'canonical', href: articleUrl }],
      script: [{
        key: 'blog-posting-schema',
        type: 'application/ld+json',
        innerHTML: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          '@id': articleUrl + '#article',
          url: articleUrl,
          mainEntityOfPage: articleUrl,
          headline: article.value.title,
          description: article.value.metaDescription,
          datePublished: article.value.publishedAt,
          dateModified: article.value.updatedAt,
          image: new URL(article.value.cover.url, homepage).href,
          author: {
            '@type': 'Person',
            name: article.value.author.name,
            url: new URL(`/artikel/author/${encodeURIComponent(article.value.author.slug)}`, homepage).href,
          },
          publisher: {
            '@type': 'Organization',
            '@id': homepage + '#organization',
            name: 'ETH Cargo',
            url: homepage,
          },
        }).replace(/</g, '\\u003c'),
      }],
    }
  })
}
</script>

<template>
  <MarketingBlogDataState :pending="isPending" :error="error" @retry="refetch()" />
  <div v-if="article && !error" :key="article.slug">
    <MarketingBlogMobileArticleToc :table-of-contents="content.toc" />

    <MarketingBlogArticleHero
      :title="article.title"
      :author="article.author.name"
      :author-to="`/artikel/author/${encodeURIComponent(article.author.slug)}`"
      :updated-at="formatArticleDate(article.updatedAt)"
      :released-at="formatArticleDate(article.publishedAt)"
      :image="article.cover.url"
      :image-alt="article.coverImageAlt"
    />

    <MarketingBlogArticleContent
      :title="article.title"
      :author="article.author.name"
      :tags="article.tags.map(tag => tag.name)"
      :author-profile="article.author"
      :banner="article.banner"
      :key-points="article.keyPoints"
      :body-html="content.bodyHtml"
      :table-of-contents="content.toc"
      :related-articles="relatedArticles"
    >
      <template v-if="article.faq" #faq>
        <MarketingBlogArticleFaq :key="article.slug" :faq="article.faq" />
      </template>
    </MarketingBlogArticleContent>
  </div>
</template>
