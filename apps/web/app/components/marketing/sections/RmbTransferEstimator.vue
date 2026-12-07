<script setup lang="ts">
import {
  ChevronDown,
  ChevronsDown,
} from 'lucide-vue-next'
import logo1688 from '~/assets/images/brand/1688.png'
import logoAlibaba from '~/assets/images/brand/alibaba.png'
import logoAlipay from '~/assets/images/brand/alipay.png'
import logoBankOfChina from '~/assets/images/brand/bank-of-china.png'
import logoTaobao from '~/assets/images/brand/taobao.png'
import logoWechatPay from '~/assets/images/brand/wechat-pay.png'
import chinaFlag from '~/assets/images/flag/china.png'
import { rmbTransferWhatsappUrl } from '~/constants/whatsapp'
import { calculateRmbTransferTotal, convertIdrToRmb, convertRmbToIdr, formatGroupedRmbInput, formatRmb, formatRmbRate, formatRmbTotal, parseRmbDecimal, RMB_DECIMAL_INPUT_LENGTH } from '~/utils/rmbTransfer'

const accountOptions = [
  { label: 'Alipay' },
  { label: 'Bank of China' },
  { label: 'WeChat Pay' },
  { label: '1688' },
  { label: 'Taobao' },
  { label: 'Alibaba' },
] as const

const brandLogos = [
  { name: 'Alipay', src: logoAlipay, widthClass: 'w-[140px]' },
  { name: 'Bank of China', src: logoBankOfChina, widthClass: 'w-[130px]' },
  { name: 'WeChat Pay', src: logoWechatPay, widthClass: 'w-[130px]' },
  { name: 'Taobao', src: logoTaobao, widthClass: 'w-[130px]' },
  { name: '1688', src: logo1688, widthClass: 'w-[95px]' },
  { name: 'Alibaba.com', src: logoAlibaba, widthClass: 'w-[160px]' },
]

const defaultIdrAmount = '10000000'
const idrAmount = ref<string | null>(defaultIdrAmount)
const { amount, account, result, resultLabel, pending, inputError, pageRate, displayedRate, reset, submit } = useRmbEstimateCalculator('Alipay', idrAmount)
const fields = [
  { currency: 'IDR', id: 'rmb-idr-amount', label: 'Nilai Konversi' },
  { currency: 'RMB', id: 'rmb-amount', label: 'Nominal Diterima' },
] as const
type Currency = (typeof fields)[number]['currency']
const rmbDraft = ref('')
const rate = computed(() => displayedRate.value?.estimatedRate ?? '')
const rmbAmount = computed(() => {
  if (idrAmount.value === null) return rmbDraft.value
  if (/^0+$/.test(idrAmount.value)) return '0'
  return result.value?.amountRmb ?? convertIdrToRmb(idrAmount.value, rate.value)
})
const conversionIdr = computed(() => idrAmount.value ?? convertRmbToIdr(amount.value, rate.value))
const nominalRmb = computed(() => idrAmount.value === null ? amount.value : rmbAmount.value)
const hasPositiveAmount = computed(() => idrAmount.value === null
  ? (parseRmbDecimal(amount.value) ?? 0n) > 0n
  : /[1-9]/.test(idrAmount.value))
const previewTotal = computed(() => displayedRate.value && (parseRmbDecimal(nominalRmb.value) ?? 0n) > 0n
  ? calculateRmbTransferTotal(nominalRmb.value, rate.value, displayedRate.value.adminFeeRmb)
  : null)
const adminIdr = computed(() => displayedRate.value ? convertRmbToIdr(displayedRate.value.adminFeeRmb, rate.value) : '')
const rateDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })
const rateTime = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' })
const sourceUpdate = computed(() => {
  const date = displayedRate.value?.sourceFetchedAt
  return date ? `${rateDate.format(new Date(date))}, ${rateTime.format(new Date(date))} WIB` : ''
})

function updateAmount(currency: Currency, event: Event) {
  const input = event.target as HTMLInputElement
  const raw = input.value.replace(/,/g, '')
  const valid = (currency === 'IDR' ? /^\d*$/ : /^\d*(?:\.\d{0,2})?$/).test(raw) && raw.length <= RMB_DECIMAL_INPUT_LENGTH
  const next = formatGroupedRmbInput(valid ? raw : currency === 'IDR' ? conversionIdr.value : rmbAmount.value)
  if (input.value !== next) {
    const offset = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/,/g, '').length
    let caret = 0
    for (let count = 0; caret < next.length && count < offset; caret++) if (next[caret] !== ',') count++
    input.value = next
    input.setSelectionRange(caret, caret)
  }
  if (!valid) return
  if (currency === 'IDR') {
    idrAmount.value = raw
    rmbDraft.value = ''
    amount.value = ''
  } else {
    idrAmount.value = null
    rmbDraft.value = raw
    amount.value = raw.replace(/\.$/, '').replace(/^\./, '0.')
  }
}

function resetAmounts() {
  idrAmount.value = null
  rmbDraft.value = ''
  reset()
}

async function submitToWhatsapp() {
  if (pending.value || !hasPositiveAmount.value) return
  const estimate = await submit()
  if (!estimate) return

  window.location.assign(rmbTransferWhatsappUrl({
    account: estimate.account,
    nominal: formatRmb(estimate.amountRmb),
    rate: formatRmbRate(estimate.estimatedRate, true),
    adminFee: formatRmbTotal(convertRmbToIdr(estimate.adminFeeRmb, estimate.estimatedRate), true),
    total: formatRmbTotal(estimate.totalRupiah, true),
  }))
}
</script>

<template>
  <section class="bg-bg-0 py-8 sm:py-12 lg:py-20">
    <UiContainer>
      <div class="grid grid-cols-1 items-start gap-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(390px,0.85fr)] lg:gap-10">
        <div class="min-w-0 lg:pt-4">
          <p class="text-[16px] font-normal text-primary-700 lg:text-[20px]">
            Layanan Pendukung
          </p>
          <h1 class="mt-1 text-[32px] font-semibold leading-tight text-primary-500 lg:mt-2 lg:text-[40px]">
            Jasa Transfer RMB
          </h1>
          <p class="mt-4 text-[16px] font-normal leading-[1.5] text-text-secondary lg:mt-7">
            Solusi pembayaran kilat dan aman untuk transaksi bisnis Anda ke China.
            Pembayaran langsung diteruskan ke rekening supplier (Bank of China),
            Alipay, WeChat Pay, hingga transaksi platform 1688, Taobao, dan Alibaba
            dengan kurs transparan.
          </p>

          <div class="mt-9 text-center">
            <p class="text-[14px] font-semibold text-primary-500">
              Kurs Estimasi RMB
            </p>
            <p class="mt-1 wrap-anywhere text-[22px] font-medium text-text-secondary">
              ¥ 1 = {{ pageRate ? formatRmbRate(pageRate.estimatedRate) : '—' }}
            </p>
          </div>

          <div class="brand-marquee -mx-4 mb-5 mt-12 overflow-hidden lg:hidden">
            <div class="brand-track">
              <ul
                v-for="copy in 2"
                :key="copy"
                class="brand-group"
                :aria-hidden="copy === 2 ? 'true' : undefined"
                :aria-label="copy === 1 ? 'Metode pembayaran transfer RMB' : undefined"
              >
                <li v-for="logo in brandLogos" :key="logo.name" class="flex h-14 shrink-0 items-center justify-center">
                  <img
                    :src="logo.src"
                    :alt="copy === 1 ? logo.name : ''"
                    class="h-auto max-h-8 max-w-[110px] object-contain"
                    :class="logo.widthClass"
                  >
                </li>
              </ul>
            </div>
          </div>

          <ul aria-label="Metode pembayaran transfer RMB" class="mx-auto mt-14 hidden max-w-[560px] grid-cols-3 gap-x-8 gap-y-6 lg:grid">
            <li
              v-for="logo in brandLogos"
              :key="logo.name"
              class="flex h-14 items-center justify-center"
            >
              <img
                :src="logo.src"
                :alt="logo.name"
                class="h-auto max-w-full object-contain"
                :class="logo.widthClass"
              >
            </li>
          </ul>

          <UiAnimatedArrowButton
            to="#rmb-transfer-workflow"
            variant="plain"
            class="mx-auto mt-12 hidden w-fit items-center gap-2 text-[16px] font-medium text-text-disable transition-colors hover:text-primary-500 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:flex"
          >
            Pelajari Prosedur Transfer RMB
            <template #trailing>
              <ChevronsDown :size="20" :stroke-width="1.8" aria-hidden="true" />
            </template>
          </UiAnimatedArrowButton>
        </div>

        <form
          id="rmb-calculator"
          aria-labelledby="rmb-calculator-title"
          class="overflow-hidden rounded-[20px] border border-border-200 bg-bg-0 shadow-md"
          novalidate
          @submit.prevent="submitToWhatsapp"
        >
          <h2 id="rmb-calculator-title" class="bg-primary-500 px-4 py-4 text-[17px] font-semibold text-bg-0 sm:px-6 lg:text-[20px]">
            Hitung Estimasi Transfer RMB
          </h2>

          <div class="p-4 sm:p-6">
            <div class="space-y-5">
              <div v-for="field in fields" :key="field.currency">
                <label :for="field.id" class="block text-[13px] text-text-tertiary">
                  {{ field.label }} <span class="sr-only">{{ field.currency }}</span>
                </label>
                <div class="mt-1 flex items-center gap-2 sm:gap-3">
                  <span aria-hidden="true" class="inline-flex shrink-0 items-center gap-2 rounded-full bg-bg-100 py-2 pl-2 pr-3 text-[13px] text-text-secondary sm:text-[14px]">
                    <img v-if="field.currency === 'RMB'" :src="chinaFlag" alt="" width="32" height="32" class="size-7 rounded-full border border-white object-cover shadow-sm sm:size-8">
                    <span v-else class="size-7 rounded-full border border-white bg-[linear-gradient(to_bottom,#ec0016_50%,#fff_50%)] shadow-sm sm:size-8" />
                    {{ field.currency }}
                  </span>
                  <input
                    :id="field.id"
                    :value="formatGroupedRmbInput(field.currency === 'IDR' ? conversionIdr : rmbAmount)"
                    type="text"
                    :inputmode="field.currency === 'IDR' ? 'numeric' : 'decimal'"
                    autocomplete="off"
                    spellcheck="false"
                    :aria-invalid="!!inputError"
                    :aria-describedby="inputError ? 'rmb-conversion-hint rmb-amount-error' : 'rmb-conversion-hint'"
                    placeholder="0"
                    class="h-12 min-w-0 flex-1 bg-transparent text-right text-[20px] font-semibold tabular-nums text-text-secondary outline-none transition-[font-size] duration-200 ease-in-out placeholder:text-text-tertiary focus:text-[24px] motion-reduce:transition-none"
                    @input="updateAmount(field.currency, $event)"
                  >
                </div>
              </div>
            </div>
            <p id="rmb-conversion-hint" class="mt-2 text-[10px] italic text-blue-700">Ketik nominal di IDR atau RMB untuk menghitung estimasi otomatis</p>
            <p v-if="inputError" id="rmb-amount-error" role="alert" class="mt-2 text-sm text-error-700">{{ inputError }}</p>

            <label for="rmb-account" class="mt-5 block text-[16px] font-normal text-text-secondary">
              Akun Tujuan
            </label>
            <div class="relative mt-2">
              <select
                id="rmb-account"
                v-model="account"
                class="h-11 w-full appearance-none rounded-lg border border-border-200 bg-bg-0 px-4 pr-11 text-[16px] font-normal text-text-tertiary outline-none transition-[border-color,box-shadow] focus:border-primary-500 focus:ring-2 focus:ring-primary-100 lg:h-12"
              >
                <option v-for="option in accountOptions" :key="option.label" :value="option.label">
                  {{ option.label }}
                </option>
              </select>
              <ChevronDown
                :size="20"
                :stroke-width="1.8"
                aria-hidden="true"
                class="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-text-tertiary"
              />
            </div>

            <dl class="mt-4 border-y border-border-200 py-4 text-[16px] font-normal text-text-secondary">
              <div class="flex flex-wrap items-center justify-between gap-x-3">
                <dt>Nominal RMB</dt>
                <dd class="min-w-0 wrap-anywhere">{{ nominalRmb && parseRmbDecimal(nominalRmb) !== null ? formatRmb(nominalRmb) : '—' }}</dd>
              </div>
              <div class="mt-3 flex flex-wrap items-start justify-between gap-x-3">
                <dt>
                  <span class="block">Kurs Referensi</span>
                  <span class="mt-0.5 block text-[11px] italic text-text-tertiary">Kurs acuan BCA per ¥ 1</span>
                </dt>
                <dd class="min-w-0 wrap-anywhere">{{ displayedRate ? formatRmbRate(displayedRate.estimatedRate, true) : '—' }}</dd>
                <dd v-if="sourceUpdate" class="w-full text-[11px] italic text-text-tertiary">Update terakhir: <time :datetime="displayedRate?.sourceFetchedAt">{{ sourceUpdate }}</time></dd>
              </div>
              <div class="mt-3 flex items-center justify-between">
                <dt>Biaya Admin</dt>
                <dd>{{ adminIdr ? formatRmbTotal(adminIdr, true) : '—' }}</dd>
              </div>
              <div v-if="result" class="mt-3 flex flex-wrap justify-between gap-x-3"><dt>Akun Tujuan</dt><dd>{{ result.account }}</dd></div>
            </dl>
            <MarketingSectionsRmbRateStatus />

            <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-5">
              <p id="rmb-total-label" class="text-[16px] font-normal text-text-secondary">
                Total Pembayaran
              </p>
              <output
                for="rmb-idr-amount rmb-amount rmb-account"
                aria-live="off"
                aria-labelledby="rmb-total-label"
                :data-snapshot-version="result?.snapshotVersion"
                class="min-w-0 max-w-full wrap-anywhere text-[24px] font-semibold text-primary-500 lg:text-[22px]"
              >
                {{ result ? formatRmbTotal(result.totalRupiah, true) : previewTotal !== null ? formatRmbTotal(previewTotal, true) : '—' }}
              </output>
            </div>
            <p v-if="result" class="text-[12px] text-text-tertiary">{{ resultLabel }}</p>

            <div class="mt-7 flex flex-wrap items-center justify-between gap-4 lg:justify-end lg:gap-7">
              <UiAnimatedArrowButton
                type="button"
                variant="plain"
                :show-arrow="false"
                class="inline-flex min-h-11 min-w-11 items-center text-[16px] font-medium text-primary-500 transition-colors hover:text-primary-700 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                @click="resetAmounts"
              >
                <span class="lg:hidden">Reset</span>
                <span class="hidden lg:inline">Reset</span>
              </UiAnimatedArrowButton>
              <UiAnimatedArrowButton
                type="submit"
                :disabled="pending || !hasPositiveAmount"
                variant="plain"
                :show-arrow="false"
                class="inline-flex h-11 min-w-[136px] items-center justify-center rounded-lg bg-primary-500 px-5 text-[16px] font-medium text-bg-0 transition-[background-color,color,box-shadow] enabled:hover:bg-primary-100 enabled:hover:text-primary-500 enabled:hover:ring-2 enabled:hover:ring-inset enabled:hover:ring-primary-500 focus-visible:bg-primary-100 focus-visible:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-50 lg:min-w-0"
              >
                <span v-if="pending" role="status">Menghitung…</span>
                <span v-else>Transfer Sekarang</span>
              </UiAnimatedArrowButton>
            </div>
          </div>
        </form>

        <UiAnimatedArrowButton
          to="#rmb-transfer-workflow"
          variant="plain"
          class="mx-auto flex w-fit items-center gap-2 text-center text-[16px] font-medium italic text-text-disable transition-colors hover:text-primary-500 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 lg:hidden"
        >
          Pelajari Prosedur Transfer RMB
          <template #trailing>
            <ChevronsDown :size="20" :stroke-width="1.8" aria-hidden="true" />
          </template>
        </UiAnimatedArrowButton>
      </div>
    </UiContainer>
  </section>
</template>

<style scoped>
.brand-track {
  display: flex;
  width: max-content;
  animation: brand-scroll 28s linear infinite;
}

.brand-group {
  display: flex;
  flex: none;
  align-items: center;
  gap: 1.75rem;
  padding-right: 1.75rem;
}

.brand-marquee:hover .brand-track {
  animation-play-state: paused;
}

@keyframes brand-scroll {
  to {
    transform: translateX(-50%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .brand-marquee {
    overflow-x: auto;
  }

  .brand-track {
    animation: none;
  }

  .brand-group[aria-hidden="true"] {
    display: none;
  }
}
</style>
