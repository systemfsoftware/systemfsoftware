import { decisionAnswerIsUsed } from './rules/decision-answer-is-used.js'
import { machineBuiltIsRun } from './rules/machine-built-is-run.js'
import { machineDecideNamesEveryCase } from './rules/machine-decide-names-every-case.js'
import { makeBodyPurity } from './rules/make-body-purity.js'
import { makeCommandSchema } from './rules/make-command-schema.js'
import { noLayerAny } from './rules/no-layer-any.js'
import { workBelongsToPorts } from './rules/work-belongs-to-ports.js'
import { workflowMatchExhaustive } from './rules/workflow-match-exhaustive.js'
import { workflowVariantConstructed } from './rules/workflow-variant-constructed.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-dmmf-workflow'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

/**
 * The rules this plugin ships for decisions and machines:
 *
 * - `make-body-purity` - the KTD3 purity gate: references inside a
 *   `Workflow.make` decision resolve to parameters, const locals, module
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
 * - `machine-decide-names-every-case` - no default case and no open matcher in
 *   the `on` handlers of `Machine.work` or `Machine.wait`, the `command` of
 *   `Machine.work`'s `decide`, or the same-file code they use.
 * - `work-belongs-to-ports` - outside work and waiting sit inside the layer of a
 *   `Machine.Service` class, nothing calls `Effect.run*`, and `run` does not
 *   read or attach the machine context or start a detached fork.
 * - `decision-answer-is-used` - a decision's answer, or a `Machine.run`, is
 *   not thrown away.
 * - `machine-built-is-run` - every `Machine.make` result reaches `Machine.run`
 *   in the same file, and `void machine` is forbidden.
 * - `no-layer-any` - `Layer.Any` and `Layer.Layer<any>` are forbidden, including
 *   through aliases and renamed imports.
 *
 * Every rule finds a decision by the call that takes it. None reads a filename.
 */
const recommendedRules = {
  [rule('workflow-match-exhaustive')]: 'error',
  [rule('make-body-purity')]: 'error',
  [rule('make-command-schema')]: 'error',
  [rule('workflow-variant-constructed')]: 'error',
  [rule('machine-decide-names-every-case')]: 'error',
  [rule('work-belongs-to-ports')]: 'error',
  [rule('decision-answer-is-used')]: 'error',
  [rule('machine-built-is-run')]: 'error',
  [rule('no-layer-any')]: 'error',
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
    'machine-decide-names-every-case': machineDecideNamesEveryCase,
    'work-belongs-to-ports': workBelongsToPorts,
    'decision-answer-is-used': decisionAnswerIsUsed,
    'machine-built-is-run': machineBuiltIsRun,
    'no-layer-any': noLayerAny,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
