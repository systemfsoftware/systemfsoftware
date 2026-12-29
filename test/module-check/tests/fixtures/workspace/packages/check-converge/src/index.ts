import type { Sku } from './sku.types.js'

export type { Sku } from './sku.types.js'
export const labelOf = (sku: Sku): string => sku.code
