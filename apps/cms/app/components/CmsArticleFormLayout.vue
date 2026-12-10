<script setup lang="ts">
defineProps<{ id: string; label: string; title: string; busy?: boolean }>()
const emit = defineEmits<{ submit: [] }>()
</script>

<template>
  <form :id="id" class="mx-auto w-full max-w-[1400px]" novalidate @submit.self.prevent="emit('submit')">
    <div class="mb-7 flex flex-wrap items-end justify-between gap-5">
      <div>
        <p class="text-[10px] font-semibold uppercase tracking-[0.17em] text-primary-500">{{ label }}</p>
        <h1 class="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.04em] text-black sm:text-[32px]">{{ title }}</h1>
        <p class="mt-1 text-[12px] text-text-disable"><slot name="description">Susun konten dan periksa tampilannya sebelum dipublikasikan.</slot></p>
      </div>
      <div v-if="$slots.toolbar" class="flex w-full flex-wrap gap-2 sm:w-auto"><slot name="toolbar" /></div>
    </div>
    <slot name="feedback" />
    <div v-if="$slots.main" :inert="busy" class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_315px]">
      <div class="min-w-0 space-y-4"><slot name="main" /></div>
      <div class="min-w-0 space-y-4"><slot name="aside" /></div>
    </div>
    <slot />
  </form>
</template>