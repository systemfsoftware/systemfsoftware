import type { Grouped } from './grouped.types.js'

export type * as Groups from './grouped.types.js'
export const bodyOfGrouped = (grouped: Grouped): string => grouped.body
