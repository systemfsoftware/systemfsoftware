export interface PriceLine {
  readonly sku: string
  readonly pence: number
}

export type PriceLines = readonly PriceLine[]
