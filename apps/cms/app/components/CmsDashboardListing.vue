<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { dashboardControl } from '~/utils/dashboard'

defineProps<{ title: string }>()
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-5">
    <header>
      <NuxtLink to="/dashboard" :class="dashboardControl" class="text-xs font-semibold text-primary-700 hover:underline"><ArrowLeft class="size-4" aria-hidden="true" /> Kembali ke dashboard</NuxtLink>
      <h1 class="text-[28px] leading-tight font-semibold tracking-tight sm:text-[32px]">{{ title }}</h1>
    </header>
    <slot />
  </div>
</template>