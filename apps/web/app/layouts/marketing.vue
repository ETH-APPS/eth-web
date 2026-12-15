<script setup lang="ts">
import { policyDirectoryPath } from '~/constants/policyDocuments'
import type { ArticleDetailLayoutState } from '~/utils/articleDetailLayout'
import { articleDetailLayoutKey } from '~/utils/articleDetailLayout'

const route = useRoute()
const articleDetail = shallowRef<ArticleDetailLayoutState>()
provide(articleDetailLayoutKey, articleDetail)
const isPolicyPage = computed(() => (
  route.path === policyDirectoryPath || route.path.startsWith(`${policyDirectoryPath}/`)
))

const isBlogDetail = computed(() => {
  const isBlogDirectoryPage = route.path === '/artikel/search'
    || route.path === '/artikel/tags'
    || route.path.startsWith('/artikel/author/')
  return route.path.startsWith('/artikel/') && !isBlogDirectoryPage
})

const isArticleFallback = computed(() => {
  const detail = articleDetail.value
  return isBlogDetail.value && !!detail && detail.slug === route.params.slug && !detail.hasArticle.value
})

const headerVariant = computed(() => (
  route.path === '/' || (isBlogDetail.value && !isArticleFallback.value) ? 'overlay' : 'light'
))

const showMultinationalRoutes = computed(() => (
  route.path !== '/' && route.path !== '/about-us' && !route.path.startsWith('/artikel') && route.path !== '/calculator' && route.path !== '/calculator-transfer-rmb' && !route.path.startsWith('/faq') && !route.path.startsWith('/glossary') && route.path !== '/promo' && route.path !== '/transfer-rmb' && route.path !== '/sourcing' && route.path !== '/cara-import-barang-dari-china' && !isPolicyPage.value
))
</script>

<template>
  <div class="min-h-screen">
    <MarketingHeader
      :variant="headerVariant"
      :class="{ 'transition-none! [&_nav_button]:transition-none!': isArticleFallback }"
    />

    <main>
      <slot />

      <MarketingSectionsMultinationalRoutes
        v-if="showMultinationalRoutes"
        :show-top-border="!['/china-cargo', '/sea-freight', '/air-freight', '/live-tracking'].includes(route.path) && !route.path.startsWith('/multinational-cargo')"
      />
    </main>
    <LazyMarketingFooter :hydrate-on-interaction="['pointerenter', 'focusin', 'click']" />
    <MarketingFloatingWhatsapp />
  </div>
</template>
