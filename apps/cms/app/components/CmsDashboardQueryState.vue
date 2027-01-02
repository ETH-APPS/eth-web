<script setup lang="ts">
import { dashboardControl, dashboardPanel } from '~/utils/dashboard'

defineProps<{ pending: boolean, fetching: boolean, failed: boolean }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="pending" :class="dashboardPanel" role="status" class="text-sm text-text-tertiary">
    Memuat data dashboard…
  </div>
  <div v-else-if="failed" :class="dashboardPanel">
    <p role="alert" class="text-sm font-medium text-text-secondary">Data dashboard belum dapat dimuat. Silakan coba lagi.</p>
    <button type="button" :class="dashboardControl" class="mt-2 px-3 text-sm font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-60" :disabled="fetching" @click="$emit('retry')">
      {{ fetching ? 'Memuat…' : 'Coba lagi' }}
    </button>
  </div>
  <slot v-else />
</template>