import type { Right } from './right.types.js'

export interface Left {
  readonly right: Right | null
}
