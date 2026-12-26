import type { Line } from './line.types.js'

export const totalOf = (lines: readonly Line[]): number => lines.reduce((sum, line) => sum + line.pence, 0)
