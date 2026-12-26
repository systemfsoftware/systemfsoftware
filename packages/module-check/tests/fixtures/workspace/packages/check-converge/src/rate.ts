import type { Rate } from './rate.schema.js'

export const percentOf = (rate: typeof Rate.Type): number => rate.percent
