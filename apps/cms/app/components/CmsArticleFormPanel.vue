<script setup lang="ts">
defineProps<{ headingId: string; title: string; description?: string; wide?: boolean }>()
</script>

<template>
  <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" :aria-labelledby="headingId">
    <div v-if="description" class="border-b border-border-200 px-5 py-5 sm:px-6">
      <h2 :id="headingId" class="text-[16px] font-semibold text-primary-500">{{ title }}</h2>
      <p class="mt-1 text-[11px] text-text-disable">{{ description }}</p>
    </div>
    <h2 v-else :id="headingId" class="border-b border-border-200 px-5 py-5 text-[16px] font-semibold text-primary-500">{{ title }}</h2>
    <slot v-if="$slots.full" name="full" />
    <div v-else class="space-y-5 px-5 py-5" :class="wide && 'sm:px-6'"><slot /></div>
  </section>
</template>