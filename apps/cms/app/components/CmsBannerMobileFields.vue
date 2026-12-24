<script setup lang="ts">
import type { BannerForm } from '~/composables/useBannerForm'
import { bannerImageAccept } from '~/composables/useBannerForm'

const props = defineProps<{ form: BannerForm }>()
const { stored, removing, mobileFile, mobileUrl, mobileAlt, errors, chooseMobile, cancelMobile, removeMobile } = props.form
const id = useId()
const actionClass = 'min-h-11 min-w-11 rounded-md border border-border-200 px-3 text-[12px] font-medium text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-500'
</script>

<template>
  <div class="min-w-0 space-y-2 border-t border-border-200 pt-4 text-[12px] text-text-secondary">
    <label :id="`${id}-label`" :for="`${id}-file`" class="block font-medium">Gambar mobile (opsional)</label>
    <input :id="`${id}-file`" type="file" :accept="bannerImageAccept" :aria-labelledby="`${id}-label`" :aria-invalid="!!errors.mobileImage" :aria-describedby="`${id}-file-help${errors.mobileImage ? ` ${id}-file-error` : ''}`" class="peer sr-only" @change="chooseMobile">
    <label :for="`${id}-file`" aria-hidden="true" class="flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border-200 p-1 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-500">
      <span class="cms-file-picker-label">Pilih file</span>
      <span class="min-w-0 truncate" :title="mobileFile?.name" role="status">{{ mobileFile?.name || (mobileUrl ? 'Gambar mobile tersimpan' : 'Belum ada file') }}</span>
    </label>
    <img v-if="mobileUrl" :src="mobileUrl" alt="" class="max-h-16 max-w-full object-contain">
    <p :id="`${id}-file-help`" class="text-[11px] text-text-tertiary">JPG, PNG, atau WebP, maksimal 5 MiB.</p>
    <p v-if="errors.mobileImage" :id="`${id}-file-error`" role="alert" class="text-error-600">{{ errors.mobileImage }}</p>
    <p v-if="removing" role="status">Gambar mobile akan dihapus setelah perubahan disimpan.</p>
    <div v-if="mobileFile || stored?.mobileImage" class="flex flex-wrap gap-2">
      <button v-if="mobileFile || removing" type="button" :class="actionClass" @click="cancelMobile">
        {{ removing ? 'Batal hapus gambar mobile' : stored?.mobileImage ? 'Batal ganti gambar mobile' : 'Batal pilih gambar mobile' }}
      </button>
      <button v-if="stored?.mobileImage && !removing" type="button" :class="actionClass" @click="removeMobile">Hapus gambar mobile</button>
    </div>
    <p v-if="errors.removeMobileImage" role="alert" class="text-error-600">{{ errors.removeMobileImage }}</p>
    <div v-if="mobileUrl">
      <label :for="`${id}-alt`" class="block font-medium">Teks alternatif gambar mobile</label>
      <input :id="`${id}-alt`" v-model="mobileAlt" type="text" aria-required="true" :aria-invalid="!!errors.mobileImageAlt" :aria-describedby="`${id}-alt-help${errors.mobileImageAlt ? ` ${id}-alt-error` : ''}`" class="mt-1.5 block min-h-11 w-full rounded-lg border border-border-200 px-3 py-2.5 outline-none focus:border-primary-500">
      <p :id="`${id}-alt-help`" class="mt-1 text-[11px] text-text-tertiary">Deskripsikan gambar untuk aksesibilitas. Teks ini tidak ditampilkan di atas gambar.</p>
    </div>
    <p v-if="errors.mobileImageAlt" :id="`${id}-alt-error`" role="alert" class="text-error-600">{{ errors.mobileImageAlt }}</p>
  </div>
</template>