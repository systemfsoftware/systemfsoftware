import type { Limit } from './limit.schema.js'

export const isLow = (limit: typeof Limit.Type): boolean => limit === 'low'
