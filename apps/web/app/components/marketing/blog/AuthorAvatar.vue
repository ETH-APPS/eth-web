<script setup lang="ts">
const props = defineProps<{ name: string, url?: string | null }>()

const avatarUrl = computed(() => props.url?.trim() || '')
const failedUrl = ref('')
const image = ref<HTMLImageElement | null>(null)

onMounted(() => {
  // An SSR image can fail before hydration attaches the error listener.
  if (image.value?.complete && !image.value.naturalWidth)
    failedUrl.value = avatarUrl.value
})
</script>

<template>
  <div class="overflow-hidden rounded-full bg-[#d9d9d9]">
    <img
      v-if="avatarUrl && avatarUrl !== failedUrl"
      :key="avatarUrl"
      ref="image"
      :src="avatarUrl"
      :alt="`Foto profil ${props.name}`"
      width="76"
      height="76"
      class="size-full object-cover"
      @error="failedUrl = avatarUrl"
    >
  </div>
</template>