import type { CallExpression, Node } from 'oxc-parser'
import type { ModuleModel } from '../model.js'
import type { Origin } from '../origin.js'
import type { Project } from '../project.js'
import type { RuleId } from '../types.js'

export interface DecisionUseContext {
  readonly project: Project
  readonly model: ModuleModel
  readonly file: string
  /** A file the runner collects. */
  readonly testFile: boolean
  /** A test file, or a helper in a folder of tests. */
  readonly testCode: boolean
  readonly effectMachinePackage: boolean
  readonly isDecisionDeclaration: (file: string, declaration: Node) => boolean
  readonly isDecisionBase: (origin: Origin) => boolean
  readonly isDecisionValue: (origin: Origin) => boolean
  readonly namespaceHoldsDecision: (file: string) => boolean
  readonly parentOf: (node: Node) => Node | undefined
  readonly climbParens: (node: Node) => Node
  readonly effectiveParent: (node: Node) => Node | undefined
  readonly callCalleeOf: (node: Node) => CallExpression | undefined
  readonly report: (node: Node, rule: RuleId, found: string, fix: string) => void
}
