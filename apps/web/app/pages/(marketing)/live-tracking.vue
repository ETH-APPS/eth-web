<script setup lang="ts">
import type { LocationQueryValue } from 'vue-router'
import { homeFaqContent } from '~/constants/faq'
import { illustratedCtaBanners } from '~/constants/illustratedCtaBanners'

const trackingBanner = illustratedCtaBanners.chinaCargo

definePageMeta({
  layout: 'marketing',
})

useHead({
  meta: [
    { name: 'keywords', content: 'cek status pengiriman impor' }
  ]
})

useSeoMeta({
  title: 'Cek Status Pengiriman Impor (Live Tracking) | ETH Cargo',
  description:
    'Pantau status pesanan dan pengiriman barang impor Anda dari akun ETH Cargo. Butuh bantuan? Hubungi tim kami di jam operasional.',
  ogTitle: 'Cek Status Pengiriman Impor (Live Tracking) | ETH Cargo',
  ogDescription:
    'Pantau status pesanan dan pengiriman barang impor Anda dari akun ETH Cargo. Butuh bantuan? Hubungi tim kami di jam operasional.',
  ogType: 'website',
})

const route = useRoute()

function queryValue(value: LocationQueryValue | LocationQueryValue[] | undefined) {
  return Array.isArray(value) ? value[0] ?? '' : value ?? ''
}

const initialMarkingId = queryValue(route.query.markingId)
const initialPin = queryValue(route.query.pin)

const trackingResult = {
  caseNumber: initialPin || '2413-OVCA',
  cargoType: 'FCL Cargo',
  currentStatus: 'Dalam Pengiriman ke Lokasi Tujuan',
  checkpoints: [
    {
      location: 'Guangzhou',
      label: 'Pabrik / Penjual',
      kind: 'seller',
      events: [
        { label: 'Packed', value: '04/04/26', status: 'complete' },
        { label: 'Deliver', value: '04/04/26', status: 'complete' },
      ],
    },
    {
      location: 'Foshan',
      label: 'Gudang Transit',
      kind: 'warehouse',
      events: [
        { label: 'Packed', value: '04/04/26', status: 'complete' },
        { label: 'Deliver', value: '04/04/26', status: 'complete' },
      ],
    },
    {
      location: 'Jakarta',
      label: 'Gudang Jakarta',
      kind: 'warehouse',
      events: [
        { label: 'Packed', value: '04/04/26', status: 'complete' },
        { label: 'QC', value: '20:52', status: 'complete' },
        { label: 'Deliver', value: '04/04/26', status: 'complete' },
        { label: 'Depart', value: '22/08/26', status: 'complete' },
      ],
    },
    {
      location: 'Your Home',
      label: 'Alamat Tujuan',
      kind: 'destination',
      active: true,
      events: [
        { label: 'ETA', value: '26, SEP 2026', status: 'current' },
        { label: 'Duration', value: '4 Weeks', status: 'pending' },
      ],
    },
  ],
} as const

const shippingTypes = [
  {
    mode: 'calculator',
    title: 'Calculator',
    description: 'Hitung estimasi biaya pengiriman berdasarkan jenis, ukuran, dan kebutuhan kargo Anda.',
    tags: ['Sea Freight', 'Air Freight'],
    to: '/calculator',
  },
  {
    mode: 'sea',
    title: 'Kargo Laut',
    description: 'Tipe kargo laut terbaik untuk bulk buying dengan kapasitas pengiriman dalam jumlah besar.',
    eta: '5–8 minggu',
    to: '/sea-freight',
  },
  {
    mode: 'air',
    title: 'Kargo Udara',
    description: 'Pilihan pengiriman cepat untuk sampel, stok mendesak, dan barang yang sensitif terhadap waktu.',
    eta: '1–7 hari',
    to: '/air-freight',
  },
] as const
</script>

<template>
  <MarketingSectionsLiveTracking
    title="Lacak Pengiriman Kargo Real-Time"
    description="Pantau status dan posisi pengiriman kargo Anda secara transparan 24/7. Masukkan kode marking atau nomor resi pengiriman Anda untuk melihat detail perjalanan pengiriman dari China ke Indonesia."
    :result="trackingResult"
    :initial-marking-id="initialMarkingId"
    :initial-pin="initialPin"
    :initial-show-result="Boolean(initialMarkingId && initialPin)"
    cta-prompt="Butuh bantuan mengenai status kendala pengiriman kargo Anda?"
    cta-label="Hubungi Customer Service"
    cta-to="#quote"
  />

  <MarketingSectionsCargoShippingTypes
    section-id="live-tracking-shipping-types"
    variant="compact"
    description="Pilih fitur dan jalur pengiriman yang paling sesuai dengan kebutuhan operasional bisnis Anda."
    :services="shippingTypes"
    animated-links
  />
  <MarketingSectionsFaq :content="homeFaqContent" />
  <div id="quote" class="pb-6 lg:pb-10">
    <UiContainer wide>
      <MarketingCargoCtaBanner
        v-bind="trackingBanner"
        animated-cta
      />
    </UiContainer>
    <MarketingSectionsQuoteBanner
      v-bind="trackingBanner"
      class="lg:hidden"
      section-id="live-tracking-mobile-quote"
      compact
      email-label="Atau hubungi kami via email:"
      :show-image="false"
      animated-cta
    />
  </div>
</template>
