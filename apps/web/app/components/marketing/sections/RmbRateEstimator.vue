<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'
import { formatRmb, formatRmbRate, formatRmbTotal, RMB_DECIMAL_INPUT_LENGTH } from '~/utils/rmbTransfer'

const transferTargets = [
  'Alipay',
  'Bank of China',
  'WeChat Pay',
  '1688',
  'Taobao',
  'Alibaba',
] as const

const { amount, account, result, resultLabel, pending, inputError, displayedRate, reset, submit } = useRmbEstimateCalculator()
</script>

<template>
  <section
    id="rmb-rate-estimator"
    aria-labelledby="rmb-rate-estimator-title"
    class="bg-bg-100 py-16 sm:py-20"
  >
    <UiContainer>
      <div class="text-center">
        <h1
          id="rmb-rate-estimator-title"
          class="text-[28px] font-semibold leading-tight text-primary-500 lg:text-[32px] lg:font-bold"
        >
          Kalkulator Transfer RMB
        </h1>

        <p class="mx-auto mt-6 max-w-[870px] text-[16px] font-normal leading-[1.5] text-text-tertiary lg:text-[20px]">
          Hitung estimasi total biaya pembayaran ke supplier China Anda secara instan. Dapatkan jaminan kurs transparan dan kompetitif untuk transaksi ke Alipay, WeChat Pay, maupun Rekening Bank lokal China.
        </p>
      </div>

      <form
        aria-labelledby="rmb-rate-estimator-title"
        class="mx-auto mt-8 max-w-[360px] rounded-[20px] border border-border-200 bg-bg-0 p-5 shadow-md sm:p-6"
        novalidate
        @submit.prevent="submit"
      >
        <label
          for="rmb-transfer-amount"
          class="mb-2 block text-[14px] font-normal text-text-secondary"
        >
          Nominal RMB Transfer (¥)
        </label>
        <input
          id="rmb-transfer-amount"
          v-model="amount"
          name="rmb-transfer-amount"
          type="text"
          :maxlength="RMB_DECIMAL_INPUT_LENGTH"
          required
          :aria-invalid="!!inputError"
          :aria-describedby="inputError ? 'rmb-transfer-amount-error' : undefined"
          inputmode="decimal"
          placeholder="Masukkan nominal dalam Yuan (¥)"
          class="h-12 w-full rounded-xl border border-border-200 bg-bg-0 px-3 text-[14px] font-normal text-text-secondary outline-none transition-[border-color,box-shadow] placeholder:text-text-disable focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
        >
        <p v-if="inputError" id="rmb-transfer-amount-error" role="alert" class="mt-2 text-sm text-error-700">{{ inputError }}</p>

        <label
          for="rmb-transfer-target"
          class="mb-2 mt-4 block text-[14px] font-normal text-text-secondary"
        >
          Platform Tujuan Transfer
        </label>
        <div class="relative">
          <select
            id="rmb-transfer-target"
            v-model="account"
            name="rmb-transfer-target"
            class="h-12 w-full appearance-none rounded-xl border border-border-200 bg-bg-0 px-3 pr-10 text-[14px] font-normal text-text-secondary outline-none transition-[border-color,box-shadow] focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
          >
            <option
              v-for="target in transferTargets"
              :key="target"
              :value="target"
            >
              {{ target }}
            </option>
          </select>

          <ChevronDown
            :size="18"
            :stroke-width="1.8"
            aria-hidden="true"
            class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary"
          />
        </div>

        <dl class="mt-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-t border-border-200 pt-4 text-text-secondary">
          <dt>
            <p class="text-[14px] font-normal">
              Kurs Estimasi per ¥ 1
            </p>
          </dt>
          <dd class="min-w-0 wrap-anywhere text-[14px] font-medium">
            {{ displayedRate ? formatRmbRate(displayedRate.estimatedRate) : '—' }}
          </dd>
        </dl>
        <MarketingSectionsRmbRateStatus />

        <div v-if="result" class="mt-4 border-t border-border-200 pt-4 text-[14px] text-text-secondary">
          <dl class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-x-4">
              <dt>Jumlah RMB</dt>
              <dd class="min-w-0 wrap-anywhere">{{ formatRmb(result.amountRmb) }}</dd>
            </div>
            <div class="flex items-center justify-between gap-4">
              <dt>Biaya Admin</dt>
              <dd>{{ formatRmb(result.adminFeeRmb) }}</dd>
            </div>
            <div class="flex flex-wrap justify-between gap-x-4"><dt>Akun Tujuan</dt><dd>{{ result.account }}</dd></div>
          </dl>
          <div class="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border-200 pt-4">
            <p id="rmb-rate-total-label">Total Pembayaran</p>
            <output
              for="rmb-transfer-amount rmb-transfer-target"
              aria-labelledby="rmb-rate-total-label"
              :data-snapshot-version="result.snapshotVersion"
              class="min-w-0 max-w-full wrap-anywhere text-[20px] font-semibold text-primary-500"
            >
              {{ formatRmbTotal(result.totalRupiah) }}
            </output>
          </div>
          <p class="mt-2 text-[12px] text-text-tertiary">{{ resultLabel }}</p>
        </div>

        <div class="mt-5 flex flex-wrap items-center justify-end gap-4">
          <UiAnimatedArrowButton
            v-if="amount !== '' || result"
            type="button"
            variant="plain"
            :show-arrow="false"
            class="inline-flex min-h-11 min-w-11 items-center text-[14px] font-medium text-primary-500 transition-colors hover:text-primary-700 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            @click="reset"
          >
            Atur Ulang
          </UiAnimatedArrowButton>
          <UiAnimatedArrowButton
            type="submit"
            :disabled="pending"
            variant="plain"
            :show-arrow="false"
            class="inline-flex h-12 items-center justify-center rounded-xl bg-primary-500 px-5 text-[14px] font-semibold text-bg-0 transition-[background-color,color,box-shadow] duration-200 hover:bg-primary-100 hover:text-primary-500 hover:ring-2 hover:ring-inset hover:ring-primary-500 focus-visible:bg-primary-100 focus-visible:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
          >
            <span v-if="pending" role="status">Menghitung…</span><template v-else>{{ result ? 'Hitung Ulang' : 'Hitung Transfer' }}</template>
          </UiAnimatedArrowButton>
        </div>
      </form>

      <p class="mx-auto mt-14 text-center text-[16px] font-normal text-text-tertiary lg:text-[20px]">
        Nilai tukar dapat berfluktuasi sewaktu-waktu mengikuti kondisi pasar. Hubungi tim CS kami untuk mengunci nilai kurs (lock rate) hari ini.
      </p>
    </UiContainer>
  </section>
</template>
