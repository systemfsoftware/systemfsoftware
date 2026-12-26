import type { PackageRule, Rule } from './rule.js'
import { decisionCallRule } from './rules/decision-call.js'
import { oneBoundaryRule } from './rules/one-boundary.js'
import { singleReaderShapeRule } from './rules/single-reader-shape.js'
import { unrelatedExportsRule } from './rules/unrelated-exports.js'
import { wholeAnswerRule } from './rules/whole-answer.js'

export const rules: readonly Rule[] = [
  oneBoundaryRule,
  decisionCallRule,
  wholeAnswerRule,
  unrelatedExportsRule,
]

export const packageRules: readonly PackageRule[] = [singleReaderShapeRule]
