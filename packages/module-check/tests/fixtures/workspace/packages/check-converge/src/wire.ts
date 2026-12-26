import type { Wire } from './wire.schema.js'

export const bodyOf = (wire: typeof Wire.Type): string => wire.body
