import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { expectCallOf } from './expect-call.js'
import { isTypeOnly } from './lane.js'
import { meta } from './one-check-per-state.config.js'
import { LAWFUL_RUNNER } from './path.config.js'
import { type DefinitionLike, definitionOf, type GetScope, unwrap } from './prop-options.js'

export type MessageIds = 'secondCheck' | 'loopCheck'

type StatementLike = ESTree.Statement | ESTree.Directive
type IdentifierNode = Extract<ESTree.Node, { readonly type: 'Identifier' }>
type GeneratorNode = ESTree.Function & { readonly type: 'FunctionExpression' }
type FunctionNode = ESTree.ArrowFunctionExpression | ESTree.Function
type VisitorKeys = Readonly<Record<string, readonly string[]>>

interface ScanContext {
  readonly context: Context
  readonly getScope: GetScope
  readonly keys: VisitorKeys
  readonly reported: Set<ESTree.Node>
  readonly analyzed: Set<ESTree.Node>
}

const RUNNER_EXPORTS: ReadonlySet<string> = new Set(['it', 'test'])
const NON_BODY_MEMBERS: ReadonlySet<string> = new Set(['prop', 'law', 'effect', 'scoped', 'scopedLive'])
const LOOP_METHODS: ReadonlySet<string> = new Set(['forEach', 'map'])
const LOOP_TYPES: ReadonlySet<string> = new Set([
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
])

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isNode = (value: unknown): value is ESTree.Node => isObject(value) && typeof value['type'] === 'string'
const isPresent = <A>(value: A | null | undefined): value is A => value !== undefined && value !== null
const optionalList = <A>(value: A | null | undefined): readonly A[] => (isPresent(value) ? [value] : [])

const oneNode = (value: unknown): readonly ESTree.Node[] => (isNode(value) ? [value] : [])
const nodesIn = (value: unknown): readonly ESTree.Node[] => Array.isArray(value) ? value.filter(isNode) : oneNode(value)
const childrenOf = (node: ESTree.Node, keys: VisitorKeys): readonly ESTree.Node[] =>
  (keys[node.type] ?? []).flatMap((key) => nodesIn(Reflect.get(node, key)))

const isIdentifierNode = (node: ESTree.Node | undefined): node is IdentifierNode => node?.type === 'Identifier'
const isImportDeclNode = (node: ESTree.Node | undefined): node is ESTree.ImportDeclaration =>
  node?.type === 'ImportDeclaration'
const isImportSpecNode = (node: ESTree.Node | undefined): node is ESTree.ImportSpecifier =>
  node?.type === 'ImportSpecifier'
const isCallNode = (node: ESTree.Node | undefined): node is ESTree.CallExpression => node?.type === 'CallExpression'
const isYieldNode = (node: ESTree.Node | undefined): node is ESTree.YieldExpression => node?.type === 'YieldExpression'
const isMemberNode = (node: ESTree.Node): node is ESTree.MemberExpression => node.type === 'MemberExpression'

const identifierNameOf = (node: ESTree.Node | undefined): string | undefined =>
  optionalList(node).filter(isIdentifierNode).map((id) => id.name)[0]
const stringValueOf = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
const importedNameOf = (spec: ESTree.ImportSpecifier): string | undefined =>
  spec.imported.type === 'Identifier' ? spec.imported.name : stringValueOf(spec.imported.value)

const importDefinitionOf = (root: IdentifierNode, getScope: GetScope): DefinitionLike | undefined =>
  optionalList(definitionOf(root, getScope)).filter((d) => d.type === 'ImportBinding')[0]
const specifierOfDef = (def: DefinitionLike | undefined): ESTree.ImportSpecifier | undefined =>
  optionalList(def?.node).filter(isImportSpecNode)[0]
const isForkValueImport = (decl: ESTree.ImportDeclaration): boolean =>
  decl.source.value === LAWFUL_RUNNER && !isTypeOnly(decl)
const forkDeclarationOf = (def: DefinitionLike | undefined): ESTree.ImportDeclaration | undefined =>
  optionalList(def?.parent).filter(isImportDeclNode).filter(isForkValueImport)[0]

const isRunnerSpecifier = (spec: ESTree.ImportSpecifier): boolean =>
  spec.importKind !== 'type' && optionalList(importedNameOf(spec)).some((n) => RUNNER_EXPORTS.has(n))
const hasForkBinding = (def: DefinitionLike | undefined): boolean =>
  forkDeclarationOf(def) !== undefined && optionalList(specifierOfDef(def)).some(isRunnerSpecifier)

const isForkRunnerRoot = (root: ESTree.Node, getScope: GetScope): boolean =>
  optionalList(root).filter(isIdentifierNode).map((id) => importDefinitionOf(id, getScope)).some(hasForkBinding)

const callTarget = (callee: ESTree.Node): ESTree.Node => {
  const node = unwrap(callee)
  return node.type === 'CallExpression' ? node.callee : node
}
const rootOfTarget = (target: ESTree.Node): ESTree.Node => target.type === 'MemberExpression' ? target.object : target
const runnerRootOf = (callee: ESTree.Node): ESTree.Node => rootOfTarget(callTarget(callee))

const targetMemberName = (callee: ESTree.Node): string | undefined =>
  optionalList(callTarget(callee)).filter(isMemberNode).map((m) => identifierNameOf(m.property))[0]
const isExcludedMember = (member: string | undefined): boolean =>
  optionalList(member).some((name) => NON_BODY_MEMBERS.has(name))
const isRunnerBodyCall = (node: ESTree.CallExpression, scan: ScanContext): boolean =>
  !isExcludedMember(targetMemberName(node.callee)) && isForkRunnerRoot(runnerRootOf(node.callee), scan.getScope)

const isGeneratorNode = (node: ESTree.Node): node is GeneratorNode =>
  node.type === 'FunctionExpression' && node.generator
const bodyFunctionsOf = (node: ESTree.CallExpression): readonly GeneratorNode[] =>
  node.arguments.filter(isGeneratorNode)

const unwrapOptional = (node: ESTree.Node | null | undefined): ESTree.Node | undefined =>
  optionalList(node).map(unwrap)[0]
const checkCallOf = (node: ESTree.Node | null | undefined): ESTree.CallExpression | undefined =>
  optionalList(unwrapOptional(node)).filter(isCallNode).filter((call) => expectCallOf(call) !== undefined)[0]
const yieldOf = (node: ESTree.Node): ESTree.YieldExpression | undefined =>
  optionalList(unwrapOptional(node)).filter(isYieldNode)[0]
const yieldCheckOf = (node: ESTree.Node): ESTree.CallExpression | undefined =>
  optionalList(yieldOf(node)).map((y) => checkCallOf(y.argument)).filter(isPresent)[0]
const isNonCheckYieldNode = (node: ESTree.Node): boolean =>
  node.type === 'YieldExpression' && yieldCheckOf(node) === undefined

const hasNonCheckYield = (node: ESTree.Node, keys: VisitorKeys): boolean => {
  if (isNonCheckYieldNode(node)) return true
  return childrenOf(node, keys).some((child) => hasNonCheckYield(child, keys))
}

const expressionInitOf = (expr: ESTree.Expression | null): ESTree.Expression | undefined => optionalList(expr)[0]
const expressionStatementExprs = (statement: StatementLike): readonly (ESTree.Expression | null)[] =>
  optionalList(statement.type === 'ExpressionStatement' ? statement.expression : undefined)
const statementExpressions = (statement: StatementLike): readonly (ESTree.Expression | null)[] => {
  if (statement.type === 'VariableDeclaration') return statement.declarations.map((d) => d.init)
  return expressionStatementExprs(statement)
}
const exprYieldCheckOf = (expr: ESTree.Expression | undefined): ESTree.CallExpression | undefined =>
  optionalList(expr).map(yieldCheckOf).filter(isPresent)[0]
const statementCheckOf = (statement: StatementLike): ESTree.CallExpression | undefined =>
  statementExpressions(statement).map(expressionInitOf).map(exprYieldCheckOf).filter(isPresent)[0]

const findFirstCheck = (node: ESTree.Node, keys: VisitorKeys): ESTree.CallExpression | undefined => {
  const own = checkCallOf(node)
  if (own !== undefined) return own
  return childrenOf(node, keys).map((child) => findFirstCheck(child, keys)).filter(isPresent)[0]
}

const reportOnce = (scan: ScanContext, node: ESTree.CallExpression, messageId: MessageIds): void =>
  optionalList(scan.reported.has(node) ? undefined : node).forEach((target) => {
    scan.reported.add(target)
    scan.context.report({ node: target, messageId, data: { check: scan.context.sourceCode.getText(target) } })
  })

const reportSecond = (check: ESTree.CallExpression | undefined, priorSaw: boolean, scan: ScanContext): void =>
  optionalList(check).filter(() => priorSaw).forEach((target) => reportOnce(scan, target, 'secondCheck'))

const priorSawOf = (saw: boolean, reset: boolean): boolean => !reset && saw
const nextSawOf = (prior: boolean, hasCheck: boolean): boolean => prior || hasCheck

const checkStatementList = (statements: readonly StatementLike[], scan: ScanContext): void => {
  let sawCheck = false
  statements.forEach((statement) => {
    const reset = hasNonCheckYield(statement, scan.keys)
    const check = statementCheckOf(statement)
    const prior = priorSawOf(sawCheck, reset)
    reportSecond(check, prior, scan)
    sawCheck = nextSawOf(prior, check !== undefined)
  })
}

const checkLoopBody = (body: ESTree.Node, scan: ScanContext): void =>
  optionalList(body).filter((b) => !hasNonCheckYield(b, scan.keys)).forEach((b) => {
    optionalList(findFirstCheck(b, scan.keys)).forEach((check) => reportOnce(scan, check, 'loopCheck'))
  })

const memberNameOf = (call: ESTree.CallExpression): string | undefined =>
  optionalList(call.callee).filter(isMemberNode).map((m) => identifierNameOf(m.property))[0]
const isLoopCallbackCall = (node: ESTree.Node): node is ESTree.CallExpression =>
  isCallNode(node) && optionalList(memberNameOf(node)).some((name) => LOOP_METHODS.has(name))

const functionArgumentsOf = (call: ESTree.CallExpression): readonly FunctionNode[] =>
  call.arguments.filter((arg): arg is FunctionNode =>
    arg.type === 'ArrowFunctionExpression' || arg.type === 'FunctionExpression'
  )
const loopBodiesIn = (node: ESTree.Node): readonly ESTree.Node[] =>
  LOOP_TYPES.has(node.type) ? optionalList(Reflect.get(node, 'body')).filter(isNode) : []
const callbackBodiesIn = (node: ESTree.Node): readonly ESTree.Node[] =>
  optionalList(node).filter(isLoopCallbackCall).flatMap((call) =>
    functionArgumentsOf(call).map((fn) => fn.body).filter(isPresent)
  )

const blockListsIn = (node: ESTree.Node): readonly (readonly StatementLike[])[] =>
  node.type === 'BlockStatement' ? [node.body] : []
const caseListsIn = (node: ESTree.Node): readonly (readonly StatementLike[])[] =>
  node.type === 'SwitchCase' ? [node.consequent] : []

const analyzeNode = (node: ESTree.Node, scan: ScanContext): void => {
  blockListsIn(node).forEach((list) => checkStatementList(list, scan))
  caseListsIn(node).forEach((list) => checkStatementList(list, scan))
  loopBodiesIn(node).forEach((body) => checkLoopBody(body, scan))
  callbackBodiesIn(node).forEach((body) => checkLoopBody(body, scan))
  childrenOf(node, scan.keys).forEach((child) => analyzeNode(child, scan))
}

const analyzeBody = (body: GeneratorNode, scan: ScanContext): void => {
  const blocks = optionalList(body.body).filter((n) => n.type === 'BlockStatement').filter((b) => !scan.analyzed.has(b))
  blocks.forEach((block) => {
    scan.analyzed.add(block)
    analyzeNode(block, scan)
  })
}

export const oneCheckPerState = defineRule({
  meta,
  create(context: Context) {
    const scan: ScanContext = {
      context,
      getScope: (node) => context.sourceCode.getScope(node),
      keys: context.sourceCode.visitorKeys,
      reported: new Set<ESTree.Node>(),
      analyzed: new Set<ESTree.Node>(),
    }
    return {
      CallExpression(node: ESTree.CallExpression) {
        optionalList(node).filter((n) => isRunnerBodyCall(n, scan)).flatMap(bodyFunctionsOf).forEach((body) =>
          analyzeBody(body, scan)
        )
      },
    }
  },
})
