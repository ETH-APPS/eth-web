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

function formatDecimal(value: string, formatter: Intl.NumberFormat, separator: string) {
  const cents = parseRmbDecimal(value)
  return cents === null ? '—' : `${formatter.format(cents / 100n)}${separator}${String(cents % 100n).padStart(2, '0')}`
}

export const formatRmb = (value: string) => `¥ ${formatDecimal(value, yuan, '.')}`
export const formatRmbRate = (value: string) => `Rp ${formatDecimal(value, idr, ',')}`
export const formatRmbTotal = (value: string) => `Rp ${idr.format(BigInt(value))}`
