import type { Rule } from './rule.js'
import { lineLimitRule } from './rules/line-limit.js'
import { oneBoundaryRule } from './rules/one-boundary.js'

export const rules: readonly Rule[] = [oneBoundaryRule, lineLimitRule]
