import { trim } from './trim.js'

export const trimmed = (texts: readonly string[]): readonly string[] => texts.map(trim)
