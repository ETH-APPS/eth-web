export interface CmsRmbRateSettings {
  marginRupiah: number
  marginVersion: number
  marginUpdatedAt: string
  marginUpdatedById: string | null
  sourceStatus: 'AVAILABLE' | 'UNAVAILABLE' | 'EXPIRED'
  source: {
    bankCode: 'bca'
    currency: 'CNH'
    quoteCurrency: 'IDR'
    rateType: 'tt-counter'
    sellRate: string
    sourceFetchedAt: string
    receivedAt: string
    validUntil: string
  } | null
  effectiveRate: string | null
  schedule: { timezone: 'Asia/Jakarta', weekdays: number[], times: string[] }
}

export interface UpdateRmbRatePayload {
  marginRupiah: number
  expectedVersion: number
}