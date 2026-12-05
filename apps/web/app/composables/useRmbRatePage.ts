import type { InjectionKey, Ref } from 'vue'
import type { ApiEnvelope } from '#shared/types/api'
import type { PublicRmbRate, RmbRateErrorCode } from '#shared/types/rmb-rate'
import { parseRmbDecimal } from '~/utils/rmbTransfer'

type RateRead = { rate: PublicRmbRate, code: null } | { rate: null, code: RmbRateErrorCode | 'ERROR' }
type RateState = 'loading' | 'available' | 'unavailable' | 'expired' | 'error'
interface RmbRateContext {
  pageRate: Readonly<Ref<PublicRmbRate | null>>
  rateState: Readonly<Ref<RateState>>
  refreshForCalculation: (signal: AbortSignal) => Promise<PublicRmbRate | null>
}

const rateKey: InjectionKey<RmbRateContext> = Symbol('rmb-rate-page')
const expired: RateRead = { rate: null, code: 'RMB_RATE_EXPIRED' }
const failed: RateRead = { rate: null, code: 'ERROR' }

async function readRate(request: typeof $fetch, signal?: AbortSignal): Promise<RateRead> {
  try {
    const { data } = await request<ApiEnvelope<PublicRmbRate>>('/api/rmb-rate', { cache: 'no-store', retry: 0, signal })
    const rate = parseRmbDecimal(data?.estimatedRate)
    const sourceAt = Date.parse(data?.sourceFetchedAt)
    const validUntil = Date.parse(data?.validUntil)
    if (rate === null || rate <= 0n || data.adminFeeRmb !== '50.00' || !Number.isFinite(sourceAt)
      || !Number.isFinite(validUntil) || validUntil <= sourceAt || typeof data.snapshotVersion !== 'string' || !data.snapshotVersion)
      return failed
    return Date.now() >= validUntil ? expired : { rate: data, code: null }
  } catch (error) {
    const body = (error as { data?: { error?: { code?: string }, data?: { error?: { code?: string } } } })?.data
    const code = body?.data?.error?.code ?? body?.error?.code
    return code === 'RMB_RATE_UNAVAILABLE' || code === 'RMB_RATE_EXPIRED' ? { rate: null, code } : failed
  }
}

export function provideRmbRatePage(page: string) {
  const request = useRequestFetch()
  if (import.meta.server) useResponseHeader('Cache-Control').value = 'no-store'
  const initial = useAsyncData(`rmb-rate:${page}`, (_app, { signal }) => readRate(request, signal), {
    lazy: true,
    getCachedData: (key, app) => app.isHydrating ? app.payload.data[key] : undefined,
  })
  const fresh = shallowRef<RateRead>()
  const current = computed(() => fresh.value ?? initial.data.value)
  const pageRate = computed(() => current.value?.rate ?? null)
  const rateState = computed<RateState>(() => {
    if (pageRate.value) return 'available'
    if (current.value?.code === 'RMB_RATE_UNAVAILABLE') return 'unavailable'
    if (current.value?.code === 'RMB_RATE_EXPIRED') return 'expired'
    return current.value || initial.error.value ? 'error' : 'loading'
  })

  async function refreshForCalculation(signal: AbortSignal) {
    const next = await readRate($fetch, signal)
    if (signal.aborted) return null
    fresh.value = next
    return next.rate
  }

  provide(rateKey, { pageRate, rateState, refreshForCalculation })
  return initial
}

export function useRmbRatePage() {
  const context = inject(rateKey)
  if (!context) throw new Error('RMB rate context is missing from the page')
  return context
}