<script setup lang="ts">
defineProps<{
  title: string
  description: string
  image?: { url: string, width?: number, height?: number }
  showMobileOption?: boolean
  mobileUrl?: string
  mobileAlt?: string
}>()

const mobile = ref(false)
// The public article's 1080px grid leaves 756px for the banner beside its sidebar.
const articleColumnWidth = 756
const viewport = useTemplateRef<HTMLDivElement>('viewport')
const zoom = ref(1)

watch(viewport, (element, _, onCleanup) => {
  if (!element) return

  function resize(width: number) {
    if (width > 0) zoom.value = Math.min(1, width / articleColumnWidth)
  }

  resize(element.clientWidth)
  const observer = new ResizeObserver(([entry]) => {
    if (entry) resize(entry.contentRect.width)
  })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })
</script>

<template>
  <div v-if="showMobileOption" role="group" aria-label="Jenis pratinjau" class="mb-3 flex flex-wrap gap-2">
    <button v-for="mode in ['Desktop', 'Mobile']" :key="mode" type="button" :aria-pressed="mobile === (mode === 'Mobile')" class="min-h-11 min-w-11 rounded-lg border border-border-200 px-3 text-[12px] font-medium text-text-secondary aria-pressed:border-primary-500 aria-pressed:text-primary-600" @click="mobile = mode === 'Mobile'">{{ mode }}</button>
  </div>
  <div v-if="mobile" data-banner-preview="mobile">
    <img v-if="mobileUrl" :src="mobileUrl" :alt="mobileAlt?.trim() ?? ''" class="mx-auto block h-auto max-w-full">
    <p v-else class="py-4 text-center text-[13px] text-text-tertiary">Belum ada gambar mobile. Banner akan memakai tampilan biasa.</p>
  </div>
  <div v-show="!mobile" ref="viewport" class="mx-auto w-full max-w-[756px] overflow-hidden">
    <div :style="{ width: `${articleColumnWidth}px`, zoom }" class="text-[14px] leading-[1.65]" inert>
      <UiArticleCtaBanner
        :title="title"
        :description="description"
        :image="image?.url"
        :image-width="image?.width"
        :image-height="image?.height"
        :image-top-offset="0"
        class="pl-8"
      />
    </div>
  </div>
</template>
