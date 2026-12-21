import { machineCallbackBoundary, workflowTransitivePurity } from './rules/machine-boundary.js'
import { makeBodyPurity } from './rules/make-body-purity.js'
import { makeCommandSchema } from './rules/make-command-schema.js'
import { workflowMatchExhaustive } from './rules/workflow-match-exhaustive.js'
import { workflowVariantConstructed } from './rules/workflow-variant-constructed.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-dmmf-workflow'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

/**
 * Boundary-scoped rules for decision construction:
 *
 * - `make-body-purity` - pure references inside a `Workflow.make` body.
 * - `workflow-match-exhaustive` - decision-freedom over the dispatch.
 * - `make-command-schema` - the command position holds a schema class.
 * - `workflow-variant-constructed` - declared return variants construct locally.
 * - `machine-callback-boundary` - machine reads and direct Effect execution.
 * - `workflow-transitive-purity` - ambient I/O through local helpers.
 */
const recommendedRules = {
  [rule('workflow-match-exhaustive')]: 'error',
  [rule('make-body-purity')]: 'error',
  [rule('make-command-schema')]: 'error',
  [rule('workflow-variant-constructed')]: 'error',
  [rule('machine-callback-boundary')]: 'error',
  [rule('workflow-transitive-purity')]: 'error',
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
    'machine-callback-boundary': machineCallbackBoundary,
    'workflow-transitive-purity': workflowTransitivePurity,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
