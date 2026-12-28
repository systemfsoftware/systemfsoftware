import { basename } from 'node:path'
import type { CallExpression, Node } from 'oxc-parser'
import { childNodesOf } from '../ast.js'
import type { ModuleModel } from '../model.js'
import type { Origin } from '../origin.js'
import type { Project } from '../project.js'
import type { Finding, RuleId } from '../types.js'
import type { DecisionUseContext } from './decision-context.js'
import { handleIdentifier, handleImportExpression } from './decision-identifier-checks.js'
import { handleMember } from './decision-member-checks.js'
import { isDecisionConstructorCall, isDecisionValueOrigin } from './decision-origins.js'
import { checkWorkflowDecideDestructuring, isDirectTopLevelConstInit } from './decision-policy.js'
import { checkRenames } from './decision-renames.js'
import { calleeText, EFFECT_MACHINE, TEST_FILE_PATTERN, TEST_FOLDER_PATTERN } from './decision-syntax.js'
import { checkUnreadableDeclarator, checkUnreadableHops } from './decision-unreadable.js'

export const makeDecisionContext = (
  project: Project,
  model: ModuleModel,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
  namespaceHoldsDecision: (file: string) => boolean,
  report: (node: Node, rule: RuleId, found: string, fix: string) => void,
): DecisionUseContext => {
  const file = project.relativeOf(model.file)
  const testFile = TEST_FILE_PATTERN.test(basename(model.file))
  const testCode = testFile || TEST_FOLDER_PATTERN.test(file)
  const effectMachinePackage = project.resolver.packageNameOfFile(model.file) === EFFECT_MACHINE
  const parents = new WeakMap<Node, Node>()

  const collectParents = (node: Node): void => {
    for (const child of childNodesOf(node)) {
      parents.set(child, node)
      collectParents(child)
    }
  }
  collectParents(model.program)

  const parentOf = (node: Node): Node | undefined => parents.get(node)

  const climbParens = (node: Node): Node => {
    let current = node
    for (;;) {
      const parent = parentOf(current)
      if (parent?.type === 'ParenthesizedExpression' && parent.expression === current) current = parent
      else return current
    }
  }

  const effectiveParent = (node: Node): Node | undefined => parentOf(climbParens(node))

  const callCalleeOf = (node: Node): CallExpression | undefined => {
    const parent = effectiveParent(node)
    if (parent?.type !== 'CallExpression') return undefined
    return parent.callee === climbParens(node) ? parent : undefined
  }

  const isDecisionBase = (origin: Origin): boolean =>
    origin.kind === 'declaration' && isDecisionDeclaration(origin.file, origin.declaration)

  const isDecisionValue = (origin: Origin): boolean => isDecisionValueOrigin(origin, isDecisionDeclaration)

  return {
    project,
    model,
    file,
    testFile,
    testCode,
    effectMachinePackage,
    isDecisionDeclaration,
    isDecisionBase,
    isDecisionValue,
    namespaceHoldsDecision,
    parentOf,
    climbParens,
    effectiveParent,
    callCalleeOf,
    report,
  }
}

export const checkModel = (
  project: Project,
  model: ModuleModel,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
  namespaceHoldsDecision: (file: string) => boolean,
  findings: Finding[],
): void => {
  const file = project.relativeOf(model.file)
  const report = (node: Node, rule: RuleId, found: string, fix: string): void => {
    const position = model.positionAt(node.start)
    findings.push({ file, line: position.line, column: position.column, rule, found, fix })
  }
  const context = makeDecisionContext(project, model, isDecisionDeclaration, namespaceHoldsDecision, report)
  const { testFile } = context

  const visit = (node: Node): void => {
    if (node.type === 'CallExpression') {
      if (!testFile && isDecisionConstructorCall(model, node) && !isDirectTopLevelConstInit(context, node)) {
        report(
          node,
          'decision-call',
          `\`${calleeText(node.callee)}(...)\` must be the direct initialiser of a top-level \`const\``,
          'write `export const decision = Workflow.make(...)` at the top level of its own file',
        )
      }
    }
    if (node.type === 'ImportExpression') {
      handleImportExpression(context, node)
      return
    }
    if (node.type === 'MemberExpression') {
      if (handleMember(context, node)) return
      for (const child of childNodesOf(node)) visit(child)
      return
    }
    if (node.type === 'Identifier') {
      handleIdentifier(context, node)
      return
    }
    if (node.type === 'VariableDeclarator') {
      checkWorkflowDecideDestructuring(context, node)
      checkUnreadableDeclarator(context, node, report)
    }
    for (const child of childNodesOf(node)) visit(child)
  }

  checkRenames(project, model, isDecisionDeclaration, report)
  checkUnreadableHops(project, model, report)
  visit(model.program)
}
