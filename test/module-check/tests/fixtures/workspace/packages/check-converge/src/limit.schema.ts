import { Schema } from 'effect'
import { limits } from './limits.js'

export const Limit = Schema.Literals(limits)
