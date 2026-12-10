<script setup lang="ts">
import { Send } from 'lucide-vue-next'

defineProps<{ label: string; disabled?: boolean; expanded?: boolean; describedBy?: string }>()
</script>

<template>
  <button
    type="submit" :disabled="disabled" :title="label" :aria-label="label" :aria-describedby="describedBy"
    :class="expanded ? 'h-14 gap-2 px-5 text-[12px] font-semibold' : 'size-14'"
    class="fixed right-6 bottom-6 z-30 flex items-center justify-center rounded-full bg-primary-500 text-white shadow-lg transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
  >
    <Send :size="22" :stroke-width="1.9" aria-hidden="true" />
    <span v-if="expanded">{{ label }}</span>
  </button>
</template>