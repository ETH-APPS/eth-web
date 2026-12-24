<script setup lang="ts">
import type { ArticleSidebarCta } from '#shared/types/article-sidebar-cta'
import articleCtaImage from '~/assets/images/marketing/article-cta.webp'

defineOptions({ inheritAttrs: false })
// Omitted by the import guide, whose static image does not use this query.
const props = defineProps<{ settings?: ArticleSidebarCta | null }>()
const configuredUrl = computed(() => props.settings?.image.url)
const link = computed(() => props.settings?.linkUrl)
const failedUrl = ref<string>()
const image = useTemplateRef<HTMLImageElement>('image')
const imageAttrs = computed(() => ({
  src: configuredUrl.value ?? articleCtaImage,
  alt: props.settings?.imageAlt ?? 'Impor dari China diurus satu pintu bersama ETH Cargo',
  width: props.settings?.image.width ?? 1240,
  height: props.settings?.image.height ?? 1920,
  loading: 'lazy' as const,
  decoding: 'async' as const,
}))

watch(configuredUrl, () => { failedUrl.value = undefined }, { flush: 'sync' })
function hideBrokenImage(element: HTMLImageElement | null) {
  if (element && element === image.value && configuredUrl.value === element.getAttribute('src'))
    failedUrl.value = configuredUrl.value
}

// Catch an error that arrived before hydration attached the event listener.
onMounted(() => {
  if (image.value?.complete && !image.value.naturalWidth)
    hideBrokenImage(image.value)
})
</script>

<template>
  <template v-if="!configuredUrl || failedUrl !== configuredUrl">
    <a
      v-if="link"
      :href="link"
      target="_blank"
      rel="noopener noreferrer"
      class="block w-fit max-w-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
    >
      <img :key="configuredUrl" ref="image" v-bind="imageAttrs" class="block h-auto w-full rounded-2xl" :class="$attrs.class" @error="hideBrokenImage($event.currentTarget as HTMLImageElement)">
    </a>
    <img v-else :key="`unlinked:${configuredUrl}`" ref="image" v-bind="imageAttrs" class="block h-auto w-full rounded-2xl" :class="$attrs.class" @error="hideBrokenImage($event.currentTarget as HTMLImageElement)">
  </template>
</template>
