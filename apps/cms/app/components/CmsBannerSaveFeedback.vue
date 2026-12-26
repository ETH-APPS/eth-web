<script setup lang="ts">
import type { BannerForm } from '~/composables/useBannerForm'

const props = defineProps<{ form: BannerForm }>()
const { formError, uncertain, checking, reviewed, reviewError, reviewSaved, allowRetry, stored } = props.form
</script>

<template>
  <div v-if="formError || uncertain" class="space-y-2 text-[12px] text-text-secondary">
    <p v-if="formError" role="alert" class="text-error-600">{{ formError }}</p>
    <template v-if="uncertain">
      <button type="button" :disabled="checking" class="min-h-11 rounded-lg border border-border-200 px-3 font-medium text-primary-600" @click="reviewSaved">
        {{ checking ? 'Memuat banner tersimpan…' : 'Periksa banner tersimpan' }}
      </button>
      <p v-if="reviewError" role="alert">{{ reviewError }}</p>
      <div v-if="reviewed" class="space-y-2 rounded-lg border border-border-200 p-3">
        <p role="status">{{ reviewed.length ? 'Hasil pembacaan banner tersimpan (isian lokal tetap utuh):' : 'Tidak ditemukan banner yang cocok. Isian lokal tetap utuh.' }}</p>
        <ul v-if="reviewed.length" class="max-h-64 space-y-3 overflow-y-auto">
          <li v-for="banner in reviewed" :key="banner.id" class="space-y-1 wrap-anywhere">
            <p class="font-semibold">{{ banner.title }}</p>
            <p>{{ banner.description }}</p>
            <p>Link tujuan tersimpan: {{ banner.linkUrl ?? 'Tidak ada override.' }}</p>
            <img :src="banner.image.url" alt="Gambar desktop tersimpan" class="max-h-20 max-w-full object-contain">
            <img v-if="banner.mobileImage" :src="banner.mobileImage.url" :alt="banner.mobileImageAlt ?? ''" class="max-h-20 max-w-full object-contain">
            <p>{{ banner.mobileImage ? banner.mobileImageAlt : 'Tidak ada gambar mobile.' }}</p>
            <NuxtLink v-if="!stored" :to="`/articles/banners/${banner.id}/edit`" target="_blank" class="inline-flex min-h-11 items-center text-primary-600 underline">Buka banner tersimpan (tab baru)</NuxtLink>
          </li>
        </ul>
        <p v-if="!stored">Pastikan banner belum tersimpan. Mengirim ulang bisa membuat banner ganda.</p>
        <button type="button" :disabled="checking" class="min-h-11 rounded-lg border border-border-200 px-3 font-medium text-primary-600" @click="allowRetry">Aktifkan simpan lagi</button>
      </div>
    </template>
  </div>
</template>