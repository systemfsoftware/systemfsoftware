import type { Left } from './left.types.js'

export interface Right {
  readonly left: Left | null
}
