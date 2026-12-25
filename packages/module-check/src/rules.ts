import type { Rule } from './rule.js'
import { decisionCallRule } from './rules/decision-call.js'
import { lineLimitRule } from './rules/line-limit.js'
import { oneBoundaryRule } from './rules/one-boundary.js'

export const rules: readonly Rule[] = [oneBoundaryRule, decisionCallRule, lineLimitRule]
