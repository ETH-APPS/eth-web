export interface PublicRmbRate {
  bankCode: 'bca'
  currency: 'CNH'
  quoteCurrency: 'IDR'
  rateType: 'tt-counter'
  estimatedRate: string
  adminFeeRmb: '50.00'
  sourceFetchedAt: string
  validUntil: string
  snapshotVersion: string
}

export type RmbRateErrorCode = 'RMB_RATE_UNAVAILABLE' | 'RMB_RATE_EXPIRED'