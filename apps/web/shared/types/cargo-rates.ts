export interface CargoRateOption {
  id: string
  label: string
  price: number
}

export interface CargoRateConfig {
  service: 'FCL' | 'LCL' | 'AIR'
  mode: 'MANUAL' | 'FIXED' | 'DROPDOWN'
  fixedPrice: number | null
  options: CargoRateOption[]
  version: number
  updatedAt: string
}
