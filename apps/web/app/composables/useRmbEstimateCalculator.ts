import type { Ref } from 'vue'
import type { PublicRmbRate } from '#shared/types/rmb-rate'
import { calculateRmbTransferTotal, convertIdrToRmb, parseRmbDecimal } from '~/utils/rmbTransfer'

type RmbEstimate = Readonly<PublicRmbRate & {
  amountRmb: string
  account: string
  totalRupiah: string
  calculatedAt: string
}>

export function useRmbEstimateCalculator(defaultAccount = 'Alipay', idrAmount?: Readonly<Ref<string | null>>) {
  const { pageRate, refreshForCalculation } = useRmbRatePage()
  const amount = ref('')
  const account = ref(defaultAccount)
  const result = shallowRef<RmbEstimate | null>(null)
  const pending = ref(false)
  const inputError = ref('')
  const resultLabel = computed(() => result.value && !pageRate.value
    ? 'Hasil sebelumnya; kurs final dikonfirmasi CS.'
    : 'Hasil estimasi; kurs final dikonfirmasi CS.')
  let active: AbortController | undefined

  function cancel() {
    active?.abort()
    active = undefined
    pending.value = false
  }

  function clear() {
    cancel()
    result.value = null
    inputError.value = ''
  }

  watch([amount, account, () => idrAmount?.value], clear, { flush: 'sync' })
  onScopeDispose(cancel)
  onBeforeRouteLeave(cancel)

  function reset() {
    clear()
    amount.value = ''
    account.value = defaultAccount
  }

  async function submit() {
    if (active) return
    let amountRmb = amount.value.trim()
    const amountIdr = idrAmount?.value
    const accountName = account.value
    const invalidMessage = 'Masukkan nominal positif hingga dua desimal (contoh: 1000.50) dan pilih akun tujuan.'
    if ((amountIdr == null ? (parseRmbDecimal(amountRmb) ?? 0n) <= 0n : !/[1-9]/.test(amountIdr)) || !accountName) {
      inputError.value = invalidMessage
      return
    }
    inputError.value = ''
    const request = new AbortController()
    active = request
    pending.value = true
    try {
      const rate = await refreshForCalculation(request.signal)
      if (!rate || active !== request) return
      if (amountIdr != null) {
        amountRmb = convertIdrToRmb(amountIdr, rate.estimatedRate)
        if ((parseRmbDecimal(amountRmb) ?? 0n) <= 0n) {
          inputError.value = 'Nominal IDR tidak dapat dikonversi ke nominal RMB yang valid.'
          return
        }
      }
      result.value = Object.freeze({
        ...rate,
        amountRmb,
        account: accountName,
        totalRupiah: calculateRmbTransferTotal(amountRmb, rate.estimatedRate, rate.adminFeeRmb),
        calculatedAt: new Date().toISOString(),
      })
      return result.value
    } finally {
      if (active === request) cancel()
    }
  }

  return { amount, account, result, resultLabel, pending, inputError, pageRate, displayedRate: computed(() => result.value ?? pageRate.value), reset, submit }
}