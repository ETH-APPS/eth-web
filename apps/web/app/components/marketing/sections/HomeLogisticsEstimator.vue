<script setup lang="ts">
const stats = [
  { value: '+10.000', label: 'Pengiriman\nSelesai' },
  { value: '98%', label: 'Tingkat Ketepatan\nWaktu' },
  { value: '+5', label: 'Rute Pengiriman\nInternasional' },
  { value: '+10', label: 'Tahun\nPengalaman' },
]
</script>

<template>
  <section
    id="home-logistics-estimator"
    aria-labelledby="home-logistics-estimator-title"
    class="bg-bg-0"
  >
    <!-- Logistics Estimator -->
    <div class="py-12 lg:py-14">
      <UiContainer>
        <div class="text-center">
          <h2
            id="home-logistics-estimator-title"
            class="text-[26px] font-semibold leading-tight text-primary-500 lg:text-[32px]"
          >
            Solusi Logistik Import Terpadu
          </h2>

          <p class="mx-auto mt-4 max-w-[850px] text-[16px] font-normal leading-[1.5] text-text-secondary lg:text-[20px]">
            Hitung estimasi pengiriman kargo dan simulasi transfer RMB untuk perencanaan impor bisnis Anda.
          </p>
        </div>

        <div class="home-estimator-grid mx-auto mt-10 grid max-w-[960px] items-start gap-6 lg:mt-14 lg:grid-cols-2 lg:gap-10">
          <MarketingRmbTransferCalculatorCard
            form-id="home-rmb-estimator-form"
            id-prefix="home-rmb"
            heading-tag="h3"
            heading-variant="compact"
            :max-rmb-digits="10"
            shadow-on-focus
            class="mx-auto w-full min-w-0 max-w-[500px] lg:max-w-none"
          />

          <!-- Cargo Estimator -->
          <MarketingSectionsRateEstimator
            section-id="home-cargo-estimator"
            title="Hitung Estimasi Kargo"
            submit-label="Hitung Estimasi Tarif"
            variant="card"
            :max-box-input-digits="10"
            show-shipping-price-field
            calculator-enabled
            class="mx-auto w-full max-w-[500px] lg:max-w-none"
          />
        </div>
      </UiContainer>
    </div>

        <!-- ETH Cargo Statistics -->
    <div class="bg-primary-500 py-12 text-white">
      <UiContainer>
        <dl class="grid grid-cols-1 gap-8 text-center md:grid-cols-2 lg:grid-cols-4">
          <div
            v-for="stat in stats"
            :key="stat.label"
          >
            <dt class="text-[46px] font-bold leading-none tracking-tight lg:text-[56px]">
              {{ stat.value }}
            </dt>

            <dd class="mt-4 whitespace-pre-line text-xl font-semibold leading-[1.3]">
              {{ stat.label }}
            </dd>
          </div>
        </dl>
      </UiContainer>
    </div>
  </section>
</template>

<style scoped>
@media (width >= 64rem) {
  .home-estimator-grid:not(:has(#home-rmb-estimator-form output, #home-cargo-estimator [aria-live='polite'])) {
    align-items: stretch;
  }
}
</style>
