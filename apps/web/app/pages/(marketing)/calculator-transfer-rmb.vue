<script setup lang="ts">
import type { MarketingFaqContent } from '~/constants/faq'
import { illustratedCtaBanners } from '~/constants/illustratedCtaBanners'

provideRmbRatePage('calculator')

definePageMeta({
  layout: 'marketing',
})

useHead({
  meta: [
    { name: 'keywords', content: 'kalkulator transfer rmb' }
  ]
})

useSeoMeta({
  title: 'Kalkulator Transfer RMB ke Rupiah | ETH Cargo',
  description: 'Hitung estimasi transfer RMB ke supplier China: (nominal + fee) × kurs estimasi. Hubungi tim ETH Cargo untuk konfirmasi kurs transaksi.',
  ogTitle: 'Kalkulator Transfer RMB ke Rupiah | ETH Cargo',
  ogDescription: 'Hitung estimasi transfer RMB ke supplier China: (nominal + fee) × kurs estimasi. Hubungi tim ETH Cargo untuk konfirmasi kurs transaksi.',
  ogType: 'website',
})

const faqContent = {
  subtitle: 'Frequently Asked Question',
  description: 'Temukan jawaban seputar waktu pemrosesan, kurs, batas transaksi, dokumen yang dibutuhkan, dan keamanan layanan transfer RMB.',
  items: [
    {
      question: 'Berapa lama estimasi waktu agar dana masuk ke akun supplier?',
      answer: 'Pengiriman dana ke platform e-wallet seperti Alipay dan WeChat Pay umumnya diproses sangat cepat (hitungan menit hingga jam pada hari kerja). Sedangkan untuk transfer langsung ke rekening bank lokal China, dana biasanya akan masuk dalam estimasi 1–2 hari kerja operasional bank.',
    },
    {
      question: 'Apakah nilai tukar (kurs) yang ditampilkan sudah pasti dan final?',
      answer: 'Kurs yang berlaku adalah transparan tanpa biaya tersembunyi. Anda dapat mengunci nilai tukar (lock rate) hari tersebut dengan langsung mengonfirmasi transaksi dan mengirimkan bukti transfer Rupiah ke tim kami.',
    },
    {
      question: 'Apakah ada batas minimal atau maksimal untuk transaksi transfer RMB?',
      answer: 'Kami melayani kebutuhan pembayaran berbagai skala, mulai dari pesanan sampel hingga bulk order partai besar. Untuk mengetahui batasan spesifik per metode pembayaran, silakan hubungi tim spesialis remittance kami.',
    },
    {
      question: 'Data apa saja yang perlu saya siapkan untuk menggunakan jasa titip transfer ini?',
      answer: 'Anda hanya perlu memberikan Commercial Invoice atau link tagihan dari supplier (misal dari 1688/Taobao), rincian nominal RMB yang harus dibayar, serta QR Code Alipay/WeChat atau detail nomor rekening penerima yang valid.',
    },
    {
      question: 'Apakah transaksi saya dijamin keamanannya?',
      answer: 'Tentu. Kami menjamin 100% keamanan dana Anda. Apabila terjadi kegagalan transfer yang disebabkan oleh kendala sistem atau penolakan bank tujuan, dana Anda akan kami refund sepenuhnya sesuai dengan nominal Rupiah yang disetorkan.',
    },
  ],
  quoteTitle: 'Siap Membayar Supplier China Anda?',
  quoteDescription: 'Hitung estimasi pembayaran atau konsultasikan kebutuhan transfer RMB bisnis Anda bersama tim ETH Cargo.',
  calculatorTo: '#rmb-rate-estimator',
} as const satisfies MarketingFaqContent

const cargoShippingTypes = [
  {
    mode: 'sea',
    title: 'Sea Freight',
    description: 'Solusi paling ekonomis untuk pengiriman barang impor skala besar (grosir) atau berdimensi berat. Tersedia layanan LCL dan FCL untuk mengefisienkan biaya operasional logistik Anda.',
    eta: '4~8 minggu',
    to: '/sea-freight',
  },
  {
    mode: 'air',
    title: 'Air Freight',
    description: 'Solusi pengiriman kilat untuk barang bernilai tinggi, produk sampel, atau komoditas prioritas yang mendesak. Memastikan rantai pasok Anda tetap berjalan cepat tanpa hambatan.',
    eta: '1~7 hari',
    to: '/air-freight',
  },
] as const

const transferBanner = illustratedCtaBanners.transfer
</script>

<template>
  <section id="rmb-rate-estimator" aria-labelledby="rmb-rate-estimator-title" class="bg-bg-100 py-16 sm:py-20">
    <UiContainer>
      <h1 id="rmb-rate-estimator-title" class="text-center text-[28px] font-semibold leading-tight text-primary-500 lg:text-[32px] lg:font-bold">
        Kalkulator Transfer RMB
      </h1>
      <p class="mx-auto mt-6 max-w-[870px] text-center text-[16px] font-normal leading-[1.5] text-text-tertiary lg:text-[20px]">
        Hitung estimasi total biaya pembayaran ke supplier China Anda secara instan. Dapatkan jaminan kurs transparan dan kompetitif untuk transaksi ke Alipay, WeChat Pay, maupun Rekening Bank lokal China.
      </p>

      <MarketingRmbTransferCalculatorCard
        form-id="rmb-rate-estimator-form"
        id-prefix="rmb-transfer"
        labelled-by="rmb-rate-estimator-title"
        class="mx-auto mt-8 w-full min-w-0 max-w-[500px]"
      />

      <p class="mx-auto mt-14 text-center text-[16px] font-normal text-text-tertiary lg:text-[20px]">
        Nilai tukar dapat berfluktuasi sewaktu-waktu mengikuti kondisi pasar. Hubungi tim CS kami untuk mengunci nilai kurs (lock rate) hari ini.
      </p>
    </UiContainer>
  </section>
  <MarketingSectionsRmbTransferReach />
  <MarketingSectionsRmbCalculationBreakdown />
  <MarketingSectionsFaq
    section-id="calculator-transfer-rmb-faq"
    :content="faqContent"
  >
    <MarketingSectionsCargoShippingTypes
      section-id="calculator-transfer-rmb-shipping-types"
      title="Tipe Pengiriman Kargo"
      description="Sesuaikan dengan kebutuhan waktu dan anggaran bisnis Anda. Kami menyediakan opsi pengiriman via laut dan udara dengan sistem All-In Door-to-Door yang aman dan transparan."
      surface="muted"
      plain-header
      :services="cargoShippingTypes"
      animated-links
    />
  </MarketingSectionsFaq>
  <div id="calculator-transfer-rmb-quote" class="pb-6 lg:pt-8 lg:pb-10">
    <UiContainer wide>
      <MarketingIllustratedCtaBanner
        v-bind="transferBanner"
        variant="standard"
      />
    </UiContainer>
    <MarketingSectionsQuoteBanner
      class="lg:hidden"
      section-id="calculator-transfer-rmb-mobile-quote"
      compact
      :title="transferBanner.title"
      :description="transferBanner.description"
      email-label="Atau hubungi kami via email:"
      :email="transferBanner.email"
      cta-label="Transfer Sekarang!"
      cta-to="#rmb-rate-estimator"
      :show-image="false"
    />
  </div>
</template>
