import type { OxlintOverride } from 'oxlint'
import { dampWorkflowStem } from './rules/damp-workflow-stem.js'
import { decisionCodeImports } from './rules/decision-code-imports.js'
import { machineCallbackBoundary, vendoredRuntimeBoundary, workflowTransitivePurity } from './rules/machine-boundary.js'
import { makeBodyPurity } from './rules/make-body-purity.js'
import { makeCommandSchema } from './rules/make-command-schema.js'
import { makeFileLocation } from './rules/make-file-location.js'
import { workflowFileExportTopology } from './rules/workflow-file-export-topology.js'
import { workflowFileMakePresence } from './rules/workflow-file-make-presence.js'
import { workflowMatchExhaustive } from './rules/workflow-match-exhaustive.js'
import { workflowVariantConstructed } from './rules/workflow-variant-constructed.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-dmmf-workflow'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

/**
 * The rules this plugin ships for decision construction:
 *
 * - `make-file-location` - the construction-site rule: `Workflow.make` may be
 *   invoked only in a `<stem>.workflow.ts` file (single-segment stem, no
 *   periods), and at most once per file.
 * - `make-body-purity` - the KTD3 purity gate: references inside a
 *   `Workflow.make` body resolve to parameters, const locals, module
 *   declarations, audited-pure imports, or bindings statically imported from a
 *   relative `*.schema.js` / `*.schema.ts` specifier; control flow is one
 *   converging first-statement guard at most.
 * - `workflow-match-exhaustive` - decision-freedom over the dispatch,
 *   keyed on the `Workflow.make` boundary.
 * - `make-command-schema` - the command position holds a schema class. Scoped
 *   to the shapes `make`'s own type bound cannot refuse: an assertion, a
 *   laundering call, a `declare`d binding. It reports nothing the compiler
 *   already reports.
 * - `workflow-file-export-topology` - exactly one non-schema value export;
 *   re-exports forbidden. Enrolled in recommended after in-tree cutover.
 * - `damp-workflow-stem` - the stem of a `<stem>.workflow.ts` file is a
 *   kebab phrase of 2-5 lowercase tokens whose camelCase equals the file's
 *   single value export. Enrolled in recommended after in-tree cutover.
 * - `workflow-file-make-presence` - a `<stem>.workflow.ts` file constructs
 *   its decision with `Workflow.make`. Enrolled in recommended after
 *   in-tree cutover.
 * - `workflow-variant-constructed` - a variant the decider's return
 *   annotation declares in its decision or error channel has no
 *   construction site in this file. Reads this file's AST alone: a variant
 *   whose class is imported is out of reach.
 * - `decision-code-imports` - every `*.workflow.ts` and `*.schema.ts` file
 *   under `src/` reaches only decision code: effect, effect-cell-types,
 *   relative `.schema`/`.workflow` files of the same package's `src/`,
 *   workspace bindings used as schemas, and kernels the repo's
 *   `decision-code.json` names with an existing proof file.
 */
const recommendedRules = {
  [rule('make-file-location')]: 'error',
  [rule('workflow-match-exhaustive')]: 'error',
  [rule('make-body-purity')]: 'error',
  [rule('make-command-schema')]: 'error',
  [rule('workflow-file-export-topology')]: 'error',
  [rule('damp-workflow-stem')]: 'error',
  [rule('workflow-file-make-presence')]: 'error',
  [rule('workflow-variant-constructed')]: 'error',
  [rule('decision-code-imports')]: 'error',
  [rule('vendored-runtime-boundary')]: 'error',
  [rule('machine-callback-boundary')]: 'error',
  [rule('workflow-transitive-purity')]: 'error',
} as const

const workflowComplexity: readonly OxlintOverride[] = [
  {
    files: ['**/src/**/*.workflow.ts'],
    rules: { complexity: ['error', { max: 1, variant: 'modified' }] },
  },
]

export default {
  meta: {
    name: PLUGIN_NAME,
  },
  rules: {
    'damp-workflow-stem': dampWorkflowStem,
    'make-file-location': makeFileLocation,
    'workflow-match-exhaustive': workflowMatchExhaustive,
    'make-body-purity': makeBodyPurity,
    'make-command-schema': makeCommandSchema,
    'workflow-file-export-topology': workflowFileExportTopology,
    'workflow-file-make-presence': workflowFileMakePresence,
    'workflow-variant-constructed': workflowVariantConstructed,
    'decision-code-imports': decisionCodeImports,
    'vendored-runtime-boundary': vendoredRuntimeBoundary,
    'machine-callback-boundary': machineCallbackBoundary,
    'workflow-transitive-purity': workflowTransitivePurity,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
      overrides: workflowComplexity,
    },
  },
}
