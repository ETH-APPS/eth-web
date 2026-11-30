<script setup lang="ts">
import { articleCard } from '~/utils/articlePresentation'
import { useAllBlogArticles } from '~/composables/useAllBlogArticles'
import { BLOG_PAGE_SIZE, parseBlogPage } from '~/utils/blogPagination'

definePageMeta({
  layout: 'marketing',
  async validate(route) {
    if (route.query.page === undefined)
      return true

    return parseBlogPage(route.query.page, 1000000) !== null
  },
})

const route = useRoute()
const isBlogChildPage = computed(() => route.path !== '/artikel' && route.path !== '/artikel/')
const catalog = useAllBlogArticles()
const homepage = useArticleHomepage(() => !isBlogChildPage.value)
const { data: catalogData, isPending, error, refetch } = catalog
const { data: homepageData, isPending: homepagePending, error: homepageError } = homepage
try {
  await Promise.all([
    catalog.suspense(),
    ...(!isBlogChildPage.value ? [homepage.suspense()] : []),
  ])
  if (error.value || homepageError.value)
    throw error.value || homepageError.value
}
catch (cause) {
  throw createError({ statusCode: 502, statusMessage: 'Artikel belum dapat dimuat', cause })
}
const allArticles = computed(() => (catalogData.value ?? [])
  .filter(article => (!route.query.category || article.category.slug === route.query.category)
    && (!route.query.author || article.author.slug === route.query.author))
  .map(articleCard))
const page = computed(() => parseBlogPage(route.query.page, Math.ceil(allArticles.value.length / BLOG_PAGE_SIZE)) ?? 1)
watchEffect(() => {
  if (!isBlogChildPage.value && catalogData.value && route.query.page !== undefined
    && parseBlogPage(route.query.page, Math.ceil(allArticles.value.length / BLOG_PAGE_SIZE)) === null) {
    showError(createError({ statusCode: 404, statusMessage: 'Halaman artikel tidak ditemukan' }))
  }
})
function retry() {
  void refetch()
  void homepage.refetch()
}
const siteUrl = useRuntimeConfig().public.siteUrl || (import.meta.dev ? useRequestURL().origin : '')
const blogUrl = siteUrl ? new URL('/artikel', siteUrl).href : ''
const pageUrl = computed(() => {
  if (!blogUrl || isBlogChildPage.value)
    return ''

  const url = new URL(blogUrl)
  if (page.value > 1)
    url.searchParams.set('page', String(page.value))
  return url.href
})
const articleListId = computed(() => pageUrl.value ? pageUrl.value + '#all-articles' : undefined)

if (blogUrl) {
  useHead(() => ({
    link: pageUrl.value
      ? [{ key: 'canonical', rel: 'canonical', href: blogUrl }]
      : [],
    script: isBlogChildPage.value ? [] : [{
      key: 'blog-collection-schema',
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        '@id': pageUrl.value + '#webpage',
        url: pageUrl.value,
        name: 'Artikel ETH Cargo',
        isPartOf: {
          '@type': 'WebSite',
          '@id': new URL('/', blogUrl).href + '#website',
          name: 'ETH Cargo',
          url: new URL('/', blogUrl).href,
        },
        mainEntity: { '@id': articleListId.value },
      }).replace(/</g, '\\u003c'),
    }],
  }))
}

useSeoMeta({
  title: 'Artikel Logistik, Ekspor, dan Impor | ETH Cargo',
  description: 'Baca artikel ETH Cargo tentang dokumen pengiriman, kargo udara, kargo laut, ekspor, dan impor.',
  ogTitle: 'Artikel Logistik, Ekspor, dan Impor | ETH Cargo',
  ogDescription: 'Baca artikel ETH Cargo tentang dokumen pengiriman, kargo udara, kargo laut, ekspor, dan impor.',
  ogType: 'website',
})

const featuredPosts = computed(() => (homepageData.value?.featured ?? []).map(article => ({
  ...articleCard(article),
  description: article.metaDescription,
  author: article.author.name,
})))
const popularPosts = computed(() => (homepageData.value?.popular ?? []).map(articleCard))
const categorySections = computed(() => (homepageData.value?.categories ?? []).map(section => ({
  ...section,
  posts: section.items.map(articleCard),
})))

</script>

<template>
  <NuxtPage v-if="isBlogChildPage" />

  <div v-else>
    <header class="bg-bg-0 pt-8 sm:pt-10 lg:pt-12">
      <UiContainer>
        <div class="mx-auto max-w-[850px] text-center">
          <h1 class="text-[32px] font-semibold leading-[1.2] text-primary-500 lg:text-[48px]">
            Blog &amp; Berita Impor
          </h1>
          <p class="mt-6 text-justify text-[16px] font-normal leading-[1.5] text-text-tertiary lg:text-center lg:text-[20px] lg:leading-[1.4]">
            Temukan panduan praktis, regulasi kepabeanan terbaru, dan strategi rantai pasok untuk memastikan kelancaran operasional impor B2B Anda bersama ETH Cargo.
          </p>
        </div>
      </UiContainer>
    </header>
    <MarketingBlogDataState
      :pending="isPending || homepagePending"
      :error="error || homepageError"
      @retry="retry"
    />
    <template v-if="!isPending && !homepagePending && !error && !homepageError">
      <MarketingBlogHeroCarousel
        v-if="featuredPosts.length"
        :posts="featuredPosts"
        :autoplay-delay="5000"
      />

      <MarketingBlogPopularPostsCarousel
        v-if="popularPosts.length"
        :posts="popularPosts"
        :autoplay-delay="4500"
      />

      <MarketingBlogCategoryPostsCarousel
        v-for="(section, index) in categorySections"
        :key="section.category.id"
        :section-id="`category-${section.category.slug}`"
        :title="section.category.name"
        :posts="section.posts"
        :view-all-to="{ path: '/artikel', query: { category: section.category.slug }, hash: '#all-articles' }"
        :autoplay-delay="5000 + index * 500"
        :class="index > 0 ? 'hidden lg:block' : ''"
      />

      <MarketingBlogAllArticles
        :key="`${route.query.category ?? ''}:${route.query.author ?? ''}`"
        :articles="allArticles"
        :per-page="BLOG_PAGE_SIZE"
        :initial-page="page"
        :schema-list-id="articleListId"
      />
    </template>
  </div>
</template>
