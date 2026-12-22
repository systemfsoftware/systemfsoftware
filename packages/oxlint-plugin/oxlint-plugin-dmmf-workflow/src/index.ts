import { makeBodyPurity } from './rules/make-body-purity.js'
import { makeCommandSchema } from './rules/make-command-schema.js'
import { workflowMatchExhaustive } from './rules/workflow-match-exhaustive.js'
import { workflowVariantConstructed } from './rules/workflow-variant-constructed.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-dmmf-workflow'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

/**
 * The rules this plugin ships for decision construction:
 *
 * - `make-body-purity` - the KTD3 purity gate: references inside a
 *   `Workflow.make` body resolve to parameters, const locals, module
 *   declarations, audited-pure imports, or a relative import the body only
 *   constructs; control flow is one converging first-statement guard at most.
 * - `workflow-match-exhaustive` - decision-freedom over the dispatch,
 *   keyed on the `Workflow.make` boundary.
 * - `make-command-schema` - the command position holds a schema class. Scoped
 *   to the shapes `make`'s own type bound cannot refuse: an assertion, a
 *   laundering call, a `declare`d binding. It reports nothing the compiler
 *   already reports.
 * - `workflow-variant-constructed` - a variant the decider's return
 *   annotation declares in its decision or error channel has no
 *   construction site in this file. Reads this file's AST alone: a variant
 *   whose class is imported is out of reach.
 *
 * Every rule finds a decision by its `Workflow.make` call. None reads a filename.
 */
const recommendedRules = {
  [rule('workflow-match-exhaustive')]: 'error',
  [rule('make-body-purity')]: 'error',
  [rule('make-command-schema')]: 'error',
  [rule('workflow-variant-constructed')]: 'error',
} as const

export default {
  meta: {
    name: PLUGIN_NAME,
  },
  rules: {
    'workflow-match-exhaustive': workflowMatchExhaustive,
    'make-body-purity': makeBodyPurity,
    'make-command-schema': makeCommandSchema,
    'workflow-variant-constructed': workflowVariantConstructed,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
