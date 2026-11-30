<script setup lang="ts">
defineProps<{ pending: boolean, error: unknown }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <UiContainer v-if="pending || error" class="py-12">
    <div class="rounded-2xl border border-border-200 bg-bg-100 p-6 text-center" :role="error ? 'alert' : 'status'">
      <p class="text-[14px] text-text-secondary">
        {{ error ? 'Artikel belum dapat dimuat. Silakan coba lagi.' : 'Memuat artikel…' }}
      </p>
      <button v-if="error" type="button" class="mt-4 min-h-11 rounded-lg bg-primary-500 px-5 text-[14px] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" @click="$emit('retry')">
        Coba lagi
      </button>
    </div>
  </UiContainer>
</template>
