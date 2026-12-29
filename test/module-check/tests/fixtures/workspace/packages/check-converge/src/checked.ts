import type { Checked } from './checked.schema.js'

export const lengthOf = (checked: typeof Checked.Type): number => checked.length
