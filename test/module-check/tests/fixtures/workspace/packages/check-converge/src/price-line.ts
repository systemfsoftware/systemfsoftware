import type { PriceLines } from './price-line.types.js'

export const totalOf = (lines: PriceLines): number => lines.reduce((sum, line) => sum + line.pence, 0)
