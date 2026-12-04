import type { PublicRmbRate } from '#shared/types/rmb-rate'
import { calculateRmbTransferTotal, parseRmbDecimal } from '~/utils/rmbTransfer'

type RmbEstimate = Readonly<PublicRmbRate & {
  amountRmb: string
  account: string
  totalRupiah: string
  calculatedAt: string
}>

export function useRmbEstimateCalculator(defaultAccount = 'Alipay') {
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

  watch([amount, account], clear, { flush: 'sync' })
  onScopeDispose(cancel)
  onBeforeRouteLeave(cancel)

  function reset() {
    clear()
    amount.value = ''
    account.value = defaultAccount
  }

  async function submit() {
    if (active) return
    const amountRmb = amount.value.trim()
    const accountName = account.value
    if ((parseRmbDecimal(amountRmb) ?? 0n) <= 0n || !accountName) {
      inputError.value = 'Masukkan nominal positif hingga dua desimal (contoh: 1000.50) dan pilih akun tujuan.'
      return
    }
    inputError.value = ''
    const request = new AbortController()
    active = request
    pending.value = true
    try {
      const rate = await refreshForCalculation(request.signal)
      if (!rate || active !== request) return
      result.value = Object.freeze({
        ...rate,
        amountRmb,
        account: accountName,
        totalRupiah: calculateRmbTransferTotal(amountRmb, rate.estimatedRate, rate.adminFeeRmb),
        calculatedAt: new Date().toISOString(),
      })
    } finally {
      if (active === request) cancel()
    }
  }

  return { amount, account, result, resultLabel, pending, inputError, pageRate, displayedRate: computed(() => result.value ?? pageRate.value), reset, submit }
}