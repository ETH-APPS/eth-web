<script setup lang="ts">
import { inputClass, labelClass } from '~/constants/article-form'
withDefaults(defineProps<{ error?: string; maxLength?: number; maxItems?: number }>(), { maxLength: 500 })
const keyPoints = defineModel<{ id: number; value: string }[]>({ required: true })
function addKeyPoint() {
  const id = Math.max(0, ...keyPoints.value.map(point => point.id)) + 1
  keyPoints.value = [...keyPoints.value, { id, value: '' }]
}
function removeKeyPoint(id: number) {
  keyPoints.value = keyPoints.value.filter(point => point.id !== id)
}
</script>

<template>
  <section class="overflow-hidden rounded-lg border border-border-200 bg-bg-0" aria-labelledby="key-points-title">
    <div class="border-b border-border-200 px-5 py-5">
      <h2 id="key-points-title" class="text-[16px] font-semibold text-primary-500">Poin utama</h2>
      <p class="mt-1 text-[11px] text-text-disable">Tampil sebagai Key Points</p>
    </div>
    <div class="space-y-4 px-5 py-5">
      <div v-for="(point, index) in keyPoints" :key="point.id">
        <div class="flex items-center justify-between">
          <label :for="`key-point-${point.id}`" :class="labelClass">Poin {{ index + 1 }}</label>
          <button v-if="keyPoints.length > 1" type="button" :aria-label="`Hapus poin ${index + 1}`" class="min-h-8 text-[11px] text-text-disable hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-primary-500" @click="removeKeyPoint(point.id)">Hapus</button>
        </div>
        <input :id="`key-point-${point.id}`" v-model="point.value" type="text" :maxlength="maxLength" :placeholder="`Tulis poin ${index + 1}...`" :class="inputClass">
      </div>
      <button type="button" class="min-h-9 text-[11px] font-medium text-primary-500 hover:underline disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-primary-500" :disabled="maxItems !== undefined && keyPoints.length >= maxItems" @click="addKeyPoint">+ Tambah poin</button>
      <p v-if="error" class="text-[11px] text-error-600">{{ error }}</p>
    </div>
  </section>
</template>
