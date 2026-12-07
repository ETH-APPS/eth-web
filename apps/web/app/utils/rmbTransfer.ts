// Technical bound on decimal input, not a transaction limit.
export const RMB_DECIMAL_INPUT_LENGTH = 24

export function parseRmbDecimal(value: string): bigint | null {
  if (typeof value !== 'string' || value.length > RMB_DECIMAL_INPUT_LENGTH || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null
  const [whole = '', fraction = ''] = value.split('.')
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
}

export function calculateRmbTransferTotal(amountRmb: string, estimatedRate: string, adminFeeRmb: string): string {
  const amount = parseRmbDecimal(amountRmb)
  const rate = parseRmbDecimal(estimatedRate)
  const admin = parseRmbDecimal(adminFeeRmb)
  if (amount === null || amount <= 0n || rate === null || rate <= 0n || admin === null)
    throw new RangeError('Invalid RMB estimate decimal')
  return (((amount + admin) * rate + 5000n) / 10000n).toString()
}

const idr = new Intl.NumberFormat('id-ID')
const yuan = new Intl.NumberFormat('en-US')

export function formatGroupedRmbInput(value: string) {
  const [whole, fraction] = value.split('.')
  return `${(whole ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction === undefined ? '' : `.${fraction}`}`
}

export function convertRmbToIdr(value: string, estimatedRate: string) {
  const amount = parseRmbDecimal(value)
  const rate = parseRmbDecimal(estimatedRate)
  if (amount === null || rate === null || rate <= 0n) return ''
  return ((amount * rate + 5000n) / 10000n).toString()
}

export function convertIdrToRmb(value: string, estimatedRate: string) {
  const rate = parseRmbDecimal(estimatedRate)
  if (!/^\d+$/.test(value) || value.length > RMB_DECIMAL_INPUT_LENGTH || rate === null || rate <= 0n) return ''
  const cents = (BigInt(value) * 10000n + rate / 2n) / rate
  const result = `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
  return parseRmbDecimal(result) === null ? '' : result
}

function formatDecimal(value: string, formatter: Intl.NumberFormat, separator: string) {
  const cents = parseRmbDecimal(value)
  return cents === null ? '—' : `${formatter.format(cents / 100n)}${separator}${String(cents % 100n).padStart(2, '0')}`
}

export const formatRmb = (value: string) => `¥ ${formatDecimal(value, yuan, '.')}`
export const formatRmbRate = (value: string, commaGrouping = false) => `Rp ${formatDecimal(value, commaGrouping ? yuan : idr, commaGrouping ? '.' : ',')}`
export const formatRmbTotal = (value: string, commaGrouping = false) => `Rp ${(commaGrouping ? yuan : idr).format(BigInt(value))}`
