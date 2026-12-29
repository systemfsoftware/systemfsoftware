import type { Weight, Width } from './two-shapes.types.js'

export const density = (weight: Weight, width: Width): number => weight.grams / width.px
