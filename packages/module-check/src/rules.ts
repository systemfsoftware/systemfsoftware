import type { Rule } from './rule.js'
import { oneBoundaryRule } from './rules/one-boundary.js'
import { unrelatedExportsRule } from './rules/unrelated-exports.js'

export const rules: readonly Rule[] = [oneBoundaryRule, unrelatedExportsRule]
