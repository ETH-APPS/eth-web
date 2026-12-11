<script setup lang="ts">
import { whatsappConsultationUrl } from '~/constants/whatsapp'

const { rateState } = useRmbRatePage()
const messages = {
  loading: 'Memuat kurs estimasi…',
  available: '',
  unavailable: 'Kurs estimasi belum tersedia.',
  expired: 'Kurs estimasi belum diperbarui.',
  error: 'Kurs estimasi gagal dimuat. Muat ulang halaman untuk mencoba lagi.',
}
</script>

<template>
  <div v-if="rateState !== 'available'" role="status" class="mt-2 text-[12px] leading-relaxed text-text-secondary">
    {{ messages[rateState] }}
    <a v-if="rateState !== 'loading'" :href="whatsappConsultationUrl" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 items-center font-medium text-primary-500 underline focus-visible:outline-2 focus-visible:outline-primary-500">Hubungi CS untuk konfirmasi kurs</a>
  </div>
</template>