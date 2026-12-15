export type CargoService = 'FCL' | 'LCL' | 'AIR'
export type CargoRateMode = 'MANUAL' | 'FIXED' | 'DROPDOWN'

export interface CargoRateOption {
  id: string
  label: string
  price: number
}

export interface CargoRateConfig {
  service: CargoService
  mode: CargoRateMode
  fixedPrice: number | null
  options: CargoRateOption[]
  version: number
  updatedAt: string
}

export interface UpdateCargoRate {
  mode: CargoRateMode
  fixedPrice: number | null
  options: CargoRateOption[]
  expectedVersion: number
}
