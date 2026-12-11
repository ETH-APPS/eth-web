<script setup lang="ts">
import axios from 'axios'
import { articleDetailLayoutKey } from '~/utils/articleDetailLayout'
import { articleCard, formatArticleDate, formatArticleUpdateDate, prepareArticleContent } from '~/utils/articlePresentation'

definePageMeta({
  layout: 'marketing',
  key: route => String(route.params.slug),
})

// Nuxt remounts this page per slug; keep the query bound to that instance.
const slug = String(useRoute().params.slug ?? '')
const detail = usePublishedArticle(slug)
const { data: article, isPending, isFetching, error, refetch } = detail
const isMissing = (cause: unknown) => axios.isAxiosError(cause) && cause.response?.status === 404

// SSR needs the article and its head tags before rendering. Browser navigation
// must mount synchronously so the nested NuxtPage can show the loading state.
onServerPrefetch(async () => {
  try {
    await detail.suspense()
    if (error.value)
      throw error.value
  }
  catch (cause) {
    const missing = isMissing(cause)
    throw createError({ statusCode: missing ? 404 : 502, statusMessage: missing ? 'Artikel tidak ditemukan' : 'Artikel belum dapat dimuat', cause })
  }
})

if (import.meta.client) {
  // SSR already waits for the article. Only client navigation needs a light navbar for the fallback.
  const layoutDetail = inject(articleDetailLayoutKey)
  if (layoutDetail) {
    const state = { slug, hasArticle: computed(() => Boolean(article.value)) }
    layoutDetail.value = state
    onScopeDispose(() => {
      if (layoutDetail.value === state)
        layoutDetail.value = undefined
    })
  }

  const nuxtApp = useNuxtApp()
  watch([error, isFetching], ([cause, fetching]) => {
    if (!fetching && isMissing(cause)) {
      nuxtApp.runWithContext(() => showError({ statusCode: 404, statusMessage: 'Artikel tidak ditemukan' }))
    }
  }, { immediate: true })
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
  <!-- The light header is in flow: subtract its 64px/70px height from the viewport. -->
  <div v-if="!article" class="grid min-h-[calc(100dvh-4rem)] place-items-center bg-white py-6 lg:min-h-[calc(100dvh-70px)]">
    <p v-if="isFetching || isPending" role="status" class="px-4 text-center text-[14px] text-text-secondary">
      Memuat artikel…
    </p>
    <MarketingBlogDataState v-else :pending="false" :error="error" @retry="refetch()" />
  </div>
  <div v-else :key="article.slug">
    <MarketingBlogMobileArticleToc :table-of-contents="content.toc" />

    <MarketingBlogArticleHero
      :title="article.title"
      :author="article.author.name"
      :author-to="`/artikel/author/${encodeURIComponent(article.author.slug)}`"
      :updated-at="formatArticleUpdateDate(article.updatedAt, article.publishedAt)"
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
