<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'
import chinaFlag from '~/assets/images/flag/china.png'
import HeightReveal from '~/components/ui/HeightReveal.vue'
import { rmbTransferWhatsappUrl } from '~/constants/whatsapp'
import { calculateRmbTransferTotal, convertIdrToRmb, convertRmbToIdr, formatGroupedRmbInput, formatRmb, formatRmbRate, formatRmbTotal, parseRmbDecimal, RMB_DECIMAL_INPUT_LENGTH } from '~/utils/rmbTransfer'

const { formId, idPrefix, headingTag = 'h2', headingVariant = 'default', labelledBy, shadowOnFocus = false, maxRmbDigits } = defineProps<{
  formId: string
  idPrefix: string
  headingTag?: 'h2' | 'h3'
  labelledBy?: string
  headingVariant?: 'default' | 'compact'
  shadowOnFocus?: boolean
  maxRmbDigits?: number
}>()

const accountOptions = [
  { label: 'Alipay' },
  { label: 'Bank of China' },
  { label: 'WeChat Pay' },
  { label: '1688' },
  { label: 'Taobao' },
  { label: 'Alibaba' },
] as const

const idrAmount = ref<string | null>(null)
const { pageRate } = useRmbRatePage()
const amount = ref('')
const account = ref('Alipay')
const fields = [
  { currency: 'IDR', id: `${idPrefix}-idr-amount`, label: 'Nilai Konversi', placeholder: 'Masukkan nominal IDR....' },
  { currency: 'RMB', id: `${idPrefix}-amount`, label: 'Nominal Diterima', placeholder: 'Masukkan nominal RMB....' },
] as const
type Currency = (typeof fields)[number]['currency']
const rmbDraft = ref('')
const rate = computed(() => pageRate.value?.estimatedRate ?? '')
const rmbAmount = computed(() => {
  if (idrAmount.value === null) return rmbDraft.value
  if (/^0+$/.test(idrAmount.value)) return '0'
  return convertIdrToRmb(idrAmount.value, rate.value)
})
const conversionIdr = computed(() => idrAmount.value ?? convertRmbToIdr(amount.value, rate.value))
const nominalRmb = computed(() => idrAmount.value === null ? amount.value : rmbAmount.value)
const previewTotal = computed(() => pageRate.value && (parseRmbDecimal(nominalRmb.value) ?? 0n) > 0n
  ? calculateRmbTransferTotal(nominalRmb.value, rate.value, pageRate.value.adminFeeRmb)
  : null)
const adminIdr = computed(() => pageRate.value ? convertRmbToIdr(pageRate.value.adminFeeRmb, rate.value) : '')
const rateDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })
const rateTime = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' })
const sourceUpdate = computed(() => {
  const date = pageRate.value?.sourceFetchedAt
  return date ? `${rateDate.format(new Date(date))}, ${rateTime.format(new Date(date))} WIB` : ''
})

function updateAmount(currency: Currency, event: Event) {
  const input = event.target as HTMLInputElement
  const raw = input.value.replace(/,/g, '')
  const withinDigitLimit = currency !== 'RMB' || maxRmbDigits === undefined || raw.replace('.', '').length <= maxRmbDigits
  const valid = (currency === 'IDR' ? /^\d*$/ : /^\d*(?:\.\d{0,2})?$/).test(raw) && raw.length <= RMB_DECIMAL_INPUT_LENGTH && withinDigitLimit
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
  amount.value = ''
  account.value = 'Alipay'
}

function openWhatsapp() {
  const total = previewTotal.value
  const snapshot = pageRate.value
  if (total === null || !snapshot) return
  window.open(rmbTransferWhatsappUrl({
    conversion: formatRmbTotal(conversionIdr.value, true),
    account: account.value,
    nominal: formatRmb(nominalRmb.value),
    rate: formatRmbRate(snapshot.estimatedRate, true),
    rateUpdatedAt: snapshot.sourceFetchedAt,
    adminFee: formatRmbTotal(adminIdr.value, true),
    total: formatRmbTotal(total, true),
  }), '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <form
    :id="formId"
    :aria-labelledby="labelledBy ?? `${formId}-title`"
    class="rmb-calculator-card flex flex-col overflow-hidden rounded-[20px] border border-border-200"
    :class="[headingVariant === 'compact' ? 'bg-white' : 'bg-bg-0', shadowOnFocus ? 'focus-within:shadow-md' : 'shadow-md']"
    novalidate
    @submit.prevent="openWhatsapp"
  >
    <component
      v-if="!labelledBy"
      :is="headingTag"
      :id="`${formId}-title`"
      class="bg-primary-500 font-semibold"
      :class="headingVariant === 'compact'
        ? 'px-5 py-3 text-left text-[16px] leading-tight text-white'
        : 'px-4 py-4 text-[17px] text-bg-0 sm:px-6 lg:text-[20px]'"
    >
      Hitung Estimasi Transfer RMB
    </component>

    <div class="flex flex-1 flex-col p-4 sm:p-6">
      <div class="space-y-5">
        <div v-for="field in fields" :key="field.currency" class="group">
          <label :for="field.id" class="block text-[13px] text-text-tertiary group-focus-within:text-primary-500">
            {{ field.label }} <span class="sr-only">{{ field.currency }}</span>
          </label>
          <div class="rmb-currency-field mt-1 flex items-center gap-2 sm:gap-3">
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
              :aria-describedby="`${idPrefix}-conversion-hint`"
              :placeholder="field.placeholder"
              class="block h-12 w-full min-w-0 flex-1 bg-transparent text-right text-[20px] font-semibold tabular-nums text-text-secondary outline-none placeholder:text-[18px] placeholder:font-normal placeholder:italic placeholder:text-text-tertiary"
              @input="updateAmount(field.currency, $event)"
            >
          </div>
        </div>
      </div>
      <p :id="`${idPrefix}-conversion-hint`" class="mt-2 text-[10px] italic text-blue-700">Ketik nominal di IDR atau RMB untuk menghitung estimasi otomatis</p>

      <label :for="`${idPrefix}-account`" class="mt-5 block text-[16px] font-normal text-text-secondary">
        Akun Tujuan
      </label>
      <div class="relative mt-2">
        <select
          :id="`${idPrefix}-account`"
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

      <div class="mt-4 border-y border-border-200 py-4 text-[16px] font-normal text-text-secondary">
        <HeightReveal :open="previewTotal !== null">
          <dl class="flex flex-wrap items-center justify-between gap-x-3 pb-3">
            <dt>Nominal RMB</dt>
            <dd class="min-w-0 wrap-anywhere">{{ formatRmb(nominalRmb) }}</dd>
          </dl>
        </HeightReveal>
        <dl class="flex flex-wrap items-start justify-between gap-x-3">
          <dt>
            <span class="block">Kurs Referensi</span>
            <span class="mt-0.5 block text-[11px] italic text-text-tertiary">Kurs acuan BCA per ¥ 1</span>
          </dt>
          <dd class="min-w-0 wrap-anywhere">{{ pageRate ? formatRmbRate(pageRate.estimatedRate, true) : '—' }}</dd>
          <dd v-if="sourceUpdate" class="w-full text-[11px] italic text-text-tertiary">Update terakhir: <time :datetime="pageRate?.sourceFetchedAt">{{ sourceUpdate }}</time></dd>
        </dl>
        <HeightReveal :open="previewTotal !== null">
          <dl class="flex items-center justify-between pt-3">
            <dt>Biaya Admin</dt>
            <dd>{{ adminIdr ? formatRmbTotal(adminIdr, true) : '—' }}</dd>
          </dl>
        </HeightReveal>
      </div>
      <MarketingSectionsRmbRateStatus />

      <HeightReveal :open="previewTotal !== null">
        <div v-if="previewTotal !== null" class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-5">
          <p :id="`${idPrefix}-total-label`" class="text-[16px] font-normal text-text-secondary">
            Total Pembayaran
          </p>
          <output
            :for="fields.map(field => field.id).join(' ')"
            aria-live="off"
            :aria-labelledby="`${idPrefix}-total-label`"
            class="min-w-0 max-w-full wrap-anywhere text-[24px] font-semibold text-primary-500 lg:text-[22px]"
          >
            {{ formatRmbTotal(previewTotal, true) }}
          </output>
        </div>
      </HeightReveal>

      <div class="mt-auto flex flex-wrap items-center justify-between gap-4 pt-7 lg:justify-end lg:gap-7">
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
          :disabled="previewTotal === null"
          variant="plain"
          :show-arrow="false"
          class="inline-flex h-11 min-w-[136px] items-center justify-center rounded-lg bg-primary-500 px-5 text-[16px] font-medium text-bg-0 transition-[background-color,color,box-shadow] enabled:hover:bg-primary-100 enabled:hover:text-primary-500 enabled:hover:ring-2 enabled:hover:ring-inset enabled:hover:ring-primary-500 focus-visible:bg-primary-100 focus-visible:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-50 lg:min-w-0"
        >
          Transfer Sekarang
        </UiAnimatedArrowButton>
      </div>
    </div>
  </form>
</template>

<style scoped>
.rmb-calculator-card {
  container-type: inline-size;
}

@container (width < 25.5rem) {
  .rmb-currency-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
    gap: 0;
  }
}
</style>
