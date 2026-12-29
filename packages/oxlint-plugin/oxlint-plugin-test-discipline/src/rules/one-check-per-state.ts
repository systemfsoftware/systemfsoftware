import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { dirname, sep } from 'node:path'
import { expectCallOf } from './expect-call.js'
import { type ExportOrigin, moduleFileOf, originOfExport } from './export-origin.js'
import { isTypeOnly } from './lane.js'
import {
  BLOCK_EXPORTS,
  EQUALITY_MATCHERS,
  FORK_PACKAGE,
  LOOP_CHECK_EXPECTED,
  LOOP_CHECK_NAME,
  meta,
  NON_BODY_MEMBERS,
  RUNNER_EXPORTS,
  SECOND_CHECK_EXPECTED,
  SECOND_CHECK_NAME,
} from './one-check-per-state.config.js'
import { type DefinitionLike, definitionOf, type GetScope, propOptionOf, unwrap } from './prop-options.js'

export type MessageIds = 'secondCheck' | 'loopCheck'

type BindingKind = 'runner' | 'namespace' | 'block'

type LoopKind = 'loop' | 'forEach' | 'map'

type IdentifierNode = Extract<ESTree.Node, { readonly type: 'Identifier' }>

type FunctionExpressionNode = ESTree.Function & { readonly type: 'FunctionExpression' }

type Callee =
  | { readonly kind: 'runner'; readonly chain: readonly string[] }
  | { readonly kind: 'block' }

interface BindingPath {
  readonly kind: BindingKind
  readonly chain: readonly string[]
}

interface CheckInfo {
  readonly node: ESTree.CallExpression
  readonly subject: string
  readonly subjectNode: ESTree.Node | undefined
  readonly expected: string | undefined
}

interface LoopContext {
  readonly kind: LoopKind
  readonly collection: string | undefined
}

type ScanState = readonly CheckInfo[]

interface ReplacementField {
  readonly key: string
  readonly value: string
  readonly shorthand: boolean
  readonly expected: string | undefined
}

interface MessageData {
  readonly [key: string]: string
  readonly name: string
  readonly expected: string
  readonly actual: string
  readonly fix: string
}

interface BindingEnv {
  readonly filename: string
  readonly getScope: GetScope
  readonly bindings: ReadonlyMap<ESTree.Node, BindingKind>
  readonly blockFunctions: ReadonlySet<ESTree.Node>
}

interface RuleEnv extends BindingEnv {
  readonly context: Context
  readonly visitorKeys: Readonly<Record<string, readonly string[]>>
  readonly blockFunctions: Set<ESTree.Node>
  readonly reported: Set<ESTree.Node>
  readonly analyzed: Set<ESTree.Node>
}

interface ScanEnv extends RuleEnv {
  readonly loop: LoopContext | undefined
  readonly driverSteps: boolean
}

type StatementLike = ESTree.Statement | ESTree.Directive

type StatementHandler = (statement: StatementLike, state: ScanState, env: ScanEnv) => ScanState

type DefinitionHandler = (
  definition: DefinitionLike,
  identifier: IdentifierNode,
  env: BindingEnv,
  depth: number,
) => BindingKind | undefined

const MAX_BINDING_DEPTH = 8
const MAX_PATH_DEPTH = 16

const NAMED_KINDS: ReadonlyMap<string, BindingKind> = new Map([
  ...[...RUNNER_EXPORTS].map((name): readonly [string, BindingKind] => [name, 'runner']),
  ...[...BLOCK_EXPORTS].map((name): readonly [string, BindingKind] => [name, 'block']),
])

const NAMESPACE_EXPORTS: readonly string[] = [...RUNNER_EXPORTS, ...BLOCK_EXPORTS]

const LOOP_KINDS: ReadonlyMap<string, LoopKind> = new Map([
  ['forEach', 'forEach'],
  ['map', 'map'],
])

const isObjectValue = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const isNode = (value: unknown): value is ESTree.Node => isObjectValue(value) && typeof value['type'] === 'string'

const isFunctionType = (node: ESTree.Node): boolean =>
  node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression'

const isFunctionNode = (
  node: ESTree.Node | undefined,
): node is ESTree.ArrowFunctionExpression | ESTree.Function => node !== undefined && isFunctionType(node)

const isGeneratorFunctionNode = (node: ESTree.Node): node is FunctionExpressionNode =>
  node.type === 'FunctionExpression' && Reflect.get(node, 'generator') === true

const isIdentifierNode = (node: ESTree.Node | undefined): node is IdentifierNode =>
  node !== undefined && node.type === 'Identifier'

const isMemberExpressionNode = (node: ESTree.Node | undefined): node is ESTree.MemberExpression =>
  node !== undefined && node.type === 'MemberExpression'

const memberExpressionOf = (node: ESTree.Node | undefined): ESTree.MemberExpression | undefined =>
  isMemberExpressionNode(node) ? node : undefined

const literalValueString = (node: ESTree.Node): string | undefined => {
  const value: unknown = Reflect.get(node, 'value')
  return typeof value === 'string' ? value : undefined
}

const stringLiteralOf = (node: ESTree.Node): string | undefined =>
  node.type === 'Literal' ? literalValueString(node) : undefined

const identifierNameOf = (node: ESTree.Node): string | undefined => isIdentifierNode(node) ? node.name : undefined

const identifierOrLiteralName = (node: ESTree.Node): string | undefined =>
  identifierNameOf(node) ?? stringLiteralOf(node)

const moduleExportNameOf = (node: ESTree.ImportSpecifier['imported']): string | undefined =>
  identifierOrLiteralName(node)

const unwrapExpression = (node: ESTree.Node): ESTree.Node => {
  const unwrapped = unwrap(node)
  return unwrapped.type === 'ChainExpression' ? unwrap(unwrapped.expression) : unwrapped
}

const childNodesOfArray = (values: readonly unknown[]): readonly ESTree.Node[] => values.filter(isNode)

const childNodesOfValue = (value: unknown): readonly ESTree.Node[] => isNode(value) ? [value] : []

const childNodesOf = (value: unknown): readonly ESTree.Node[] =>
  Array.isArray(value) ? childNodesOfArray(value) : childNodesOfValue(value)

const childNodesOfKey = (node: ESTree.Node, key: string): readonly ESTree.Node[] => childNodesOf(Reflect.get(node, key))

const childrenOf = (
  node: ESTree.Node,
  keys: Readonly<Record<string, readonly string[]>>,
): readonly ESTree.Node[] => (keys[node.type] ?? []).flatMap((key) => childNodesOfKey(node, key))

const computedMemberName = (member: ESTree.MemberExpression): string | undefined => stringLiteralOf(member.property)

const staticMemberName = (member: ESTree.MemberExpression): string | undefined => identifierNameOf(member.property)

const memberNameOf = (member: ESTree.MemberExpression): string | undefined =>
  member.computed ? computedMemberName(member) : staticMemberName(member)

const computedPropertyName = (
  property: { readonly computed: boolean; readonly key: ESTree.PropertyKey },
): string | undefined => property.computed ? undefined : identifierOrLiteralName(property.key)

const isForkPackage = (source: string): boolean => source === FORK_PACKAGE || source.startsWith(`${FORK_PACKAGE}/`)

const isUnderRoot = (root: string, file: string): boolean => file === root || file.startsWith(`${root}${sep}`)

const isDeclaredOrigin = (
  origin: ExportOrigin,
): origin is Extract<ExportOrigin, { readonly _tag: 'Declared' }> => origin._tag === 'Declared'

const forkRootOf = (filename: string): string | undefined => {
  const manifest = moduleFileOf(`${FORK_PACKAGE}/package.json`, filename)
  return manifest === undefined ? undefined : dirname(manifest)
}

const originInRoot = (origin: ExportOrigin, root: string): boolean =>
  isDeclaredOrigin(origin) && isUnderRoot(root, origin.file)

const isForkOrigin = (origin: ExportOrigin, filename: string): boolean => {
  const root = forkRootOf(filename)
  return root === undefined ? false : originInRoot(origin, root)
}

const namedKind = (name: string): BindingKind | undefined => NAMED_KINDS.get(name)

const declaredNameOf = (origin: ExportOrigin): string | undefined => isDeclaredOrigin(origin) ? origin.name : undefined

const namedKindOfOrigin = (origin: ExportOrigin): BindingKind | undefined => {
  const name = declaredNameOf(origin)
  return name === undefined ? undefined : namedKind(name)
}

const kindOfResolvedOrigin = (origin: ExportOrigin, filename: string): BindingKind | undefined =>
  isForkOrigin(origin, filename) ? namedKindOfOrigin(origin) : undefined

const kindFromModule = (
  moduleFile: string,
  importedName: string,
  filename: string,
): BindingKind | undefined => kindOfResolvedOrigin(originOfExport(moduleFile, importedName), filename)

const resolvedImportKind = (
  source: string,
  importedName: string,
  filename: string,
): BindingKind | undefined => {
  const moduleFile = moduleFileOf(source, filename)
  return moduleFile === undefined ? undefined : kindFromModule(moduleFile, importedName, filename)
}

const importKindOf = (
  source: string,
  importedName: string,
  filename: string,
): BindingKind | undefined =>
  isForkPackage(source)
    ? namedKind(importedName)
    : resolvedImportKind(source, importedName, filename)

const namespaceExportIsFork = (
  moduleFile: string,
  name: string,
  filename: string,
): boolean => isForkOrigin(originOfExport(moduleFile, name), filename)

const moduleNamespaceIsFork = (moduleFile: string, filename: string): boolean =>
  NAMESPACE_EXPORTS.some((name) => namespaceExportIsFork(moduleFile, name, filename))

const resolvedNamespaceIsFork = (source: string, filename: string): boolean => {
  const moduleFile = moduleFileOf(source, filename)
  return moduleFile === undefined ? false : moduleNamespaceIsFork(moduleFile, filename)
}

const namespaceIsFork = (source: string, filename: string): boolean =>
  isForkPackage(source) ? true : resolvedNamespaceIsFork(source, filename)

const namespaceKindOf = (source: string, filename: string): BindingKind | undefined =>
  namespaceIsFork(source, filename) ? 'namespace' : undefined

const importedNameOfSpecifier = (specifier: ESTree.ImportSpecifier): string | undefined =>
  specifier.importKind === 'type' ? undefined : moduleExportNameOf(specifier.imported)

const namedSpecifierKind = (
  specifier: ESTree.ImportSpecifier,
  source: string,
  filename: string,
): BindingKind | undefined => {
  const importedName = importedNameOfSpecifier(specifier)
  return importedName === undefined ? undefined : importKindOf(source, importedName, filename)
}

const namespaceSpecifierKind = (
  specifier: ESTree.ImportDeclaration['specifiers'][number],
  source: string,
  filename: string,
): BindingKind | undefined =>
  specifier.type === 'ImportNamespaceSpecifier' ? namespaceKindOf(source, filename) : undefined

const specifierKindOf = (
  specifier: ESTree.ImportDeclaration['specifiers'][number],
  source: string,
  filename: string,
): BindingKind | undefined =>
  specifier.type === 'ImportSpecifier'
    ? namedSpecifierKind(specifier, source, filename)
    : namespaceSpecifierKind(specifier, source, filename)

const specifierEntryOf = (
  specifier: ESTree.ImportDeclaration['specifiers'][number],
  source: string,
  filename: string,
): ReadonlyArray<readonly [ESTree.Node, BindingKind]> => {
  const kind = specifierKindOf(specifier, source, filename)
  return kind === undefined ? [] : [[specifier, kind]]
}

const valueImportEntries = (
  statement: ESTree.ImportDeclaration,
  filename: string,
): ReadonlyArray<readonly [ESTree.Node, BindingKind]> =>
  statement.specifiers.flatMap((specifier) => specifierEntryOf(specifier, statement.source.value, filename))

const importEntries = (
  statement: ESTree.ImportDeclaration,
  filename: string,
): ReadonlyArray<readonly [ESTree.Node, BindingKind]> =>
  isTypeOnly(statement) ? [] : valueImportEntries(statement, filename)

const declarationEntries = (
  statement: ESTree.Program['body'][number],
  filename: string,
): ReadonlyArray<readonly [ESTree.Node, BindingKind]> =>
  statement.type === 'ImportDeclaration' ? importEntries(statement, filename) : []

const importedBindingsOf = (
  program: ESTree.Program,
  filename: string,
): ReadonlyMap<ESTree.Node, BindingKind> =>
  new Map(program.body.flatMap((statement) => declarationEntries(statement, filename)))

const awaitedOf = (raw: ESTree.Node): ESTree.AwaitExpression | undefined => {
  const node = unwrapExpression(raw)
  return node.type === 'AwaitExpression' ? node : undefined
}

const importArgumentOf = (argument: ESTree.Node): ESTree.ImportExpression | undefined => {
  const node = unwrapExpression(argument)
  return node.type === 'ImportExpression' ? node : undefined
}

const importExpressionOf = (raw: ESTree.Node): ESTree.ImportExpression | undefined => {
  const awaited = awaitedOf(raw)
  return awaited === undefined ? undefined : importArgumentOf(awaited.argument)
}

const literalSourceOf = (raw: ESTree.Node): string | undefined => {
  const node = unwrapExpression(raw)
  return stringLiteralOf(node)
}

const dynamicImportSource = (raw: ESTree.Node): string | undefined => {
  const importExpression = importExpressionOf(raw)
  return importExpression === undefined ? undefined : literalSourceOf(importExpression.source)
}

const propertyLocalNameOf = (
  property: ESTree.ObjectPattern['properties'][number],
): string | undefined => property.type === 'Property' ? bindingIdentifierName(property.value) : undefined

const propertyKeyOfPatternPart = (
  property: ESTree.ObjectPattern['properties'][number],
): string | undefined => property.type === 'Property' ? computedPropertyName(property) : undefined

const destructuredImportName = (pattern: ESTree.ObjectPattern, localName: string): string | undefined => {
  const property = pattern.properties.find((candidate) => propertyLocalNameOf(candidate) === localName)
  return property === undefined ? undefined : propertyKeyOfPatternPart(property)
}

const importedKeyOf = (pattern: ESTree.BindingPattern, localName: string): string | undefined =>
  pattern.type === 'ObjectPattern' ? destructuredImportName(pattern, localName) : undefined

const dynamicObjectImportKind = (
  source: string,
  pattern: ESTree.BindingPattern,
  localName: string,
  filename: string,
): BindingKind | undefined => {
  const imported = importedKeyOf(pattern, localName)
  return imported === undefined ? undefined : importKindOf(source, imported, filename)
}

const dynamicImportKind = (
  source: string,
  pattern: ESTree.BindingPattern,
  localName: string,
  filename: string,
): BindingKind | undefined =>
  pattern.type === 'Identifier'
    ? namespaceKindOf(source, filename)
    : dynamicObjectImportKind(source, pattern, localName, filename)

const assignmentPatternName = (value: ESTree.Node): string | undefined =>
  value.type === 'AssignmentPattern' ? identifierNameOf(value.left) : undefined

const bindingIdentifierName = (value: ESTree.Node): string | undefined =>
  identifierNameOf(value) ?? assignmentPatternName(value)

const definitionWithinDepth = (
  identifier: IdentifierNode,
  env: BindingEnv,
  depth: number,
): DefinitionLike | undefined => depth > MAX_BINDING_DEPTH ? undefined : definitionOf(identifier, env.getScope)

const resolveBinding = (
  identifier: IdentifierNode,
  env: BindingEnv,
  depth: number,
): BindingKind | undefined => {
  const definition = definitionWithinDepth(identifier, env, depth)
  return definition === undefined ? undefined : kindOfDefinition(definition, identifier, env, depth)
}

const pathBindingKind = (raw: ESTree.Node, env: BindingEnv, depth: number): BindingKind | undefined => {
  const path = bindingPathOf(raw, env, depth + 1)
  return path === undefined ? undefined : path.kind
}

const aliasInitializerKind = (
  raw: ESTree.Node,
  pattern: ESTree.BindingPattern,
  env: BindingEnv,
  depth: number,
): BindingKind | undefined => pattern.type === 'Identifier' ? pathBindingKind(raw, env, depth) : undefined

const importInitializerKind = (
  raw: ESTree.Node,
  pattern: ESTree.BindingPattern,
  localName: string,
  env: BindingEnv,
): BindingKind | undefined => {
  const source = dynamicImportSource(raw)
  return source === undefined
    ? undefined
    : dynamicImportKind(source, pattern, localName, env.filename)
}

const initializerKind = (
  raw: ESTree.Node,
  pattern: ESTree.BindingPattern,
  localName: string,
  env: BindingEnv,
  depth: number,
): BindingKind | undefined => {
  const fromImport = importInitializerKind(raw, pattern, localName, env)
  return fromImport === undefined ? aliasInitializerKind(raw, pattern, env, depth) : fromImport
}

const variableDeclaratorKind = (
  declarator: ESTree.VariableDeclarator,
  localName: string,
  env: BindingEnv,
  depth: number,
): BindingKind | undefined => {
  const init = declarator.init
  return init === null
    ? undefined
    : initializerKind(init, declarator.id, localName, env, depth)
}

const declaratorNodeOf = (definition: DefinitionLike): ESTree.VariableDeclarator | undefined =>
  definition.node.type === 'VariableDeclarator' ? definition.node : undefined

const importBindingKind: DefinitionHandler = (definition, _identifier, env) => env.bindings.get(definition.node)

const parameterBindingKind: DefinitionHandler = (definition, _identifier, env) =>
  env.blockFunctions.has(definition.node) ? 'runner' : undefined

const variableBindingKind: DefinitionHandler = (definition, identifier, env, depth) => {
  const declarator = declaratorNodeOf(definition)
  return declarator === undefined
    ? undefined
    : variableDeclaratorKind(declarator, identifier.name, env, depth)
}

const handlerEntry = <H>(key: string, handler: H): readonly [string, H] => [key, handler]

const DEFINITION_HANDLERS: ReadonlyMap<string, DefinitionHandler> = new Map([
  handlerEntry('ImportBinding', importBindingKind),
  handlerEntry('Parameter', parameterBindingKind),
  handlerEntry('Variable', variableBindingKind),
])

const kindOfDefinition = (
  definition: DefinitionLike,
  identifier: IdentifierNode,
  env: BindingEnv,
  depth: number,
): BindingKind | undefined => {
  const handler = DEFINITION_HANDLERS.get(definition.type)
  return handler === undefined ? undefined : handler(definition, identifier, env, depth)
}

const pathOfIdentifier = (
  identifier: IdentifierNode,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined => {
  const kind = resolveBinding(identifier, env, depth)
  return kind === undefined ? undefined : { kind, chain: [] }
}

const isNamespaceRootPath = (path: BindingPath): boolean => path.kind === 'namespace' && path.chain.length === 0

const namespaceMemberPath = (property: string): BindingPath | undefined => {
  const kind = namedKind(property)
  return kind === undefined ? undefined : { kind, chain: [] }
}

const runnerMemberPath = (inner: BindingPath, property: string): BindingPath | undefined =>
  inner.kind === 'runner' ? { kind: 'runner', chain: [...inner.chain, property] } : undefined

const extendPath = (inner: BindingPath, property: string): BindingPath | undefined =>
  isNamespaceRootPath(inner) ? namespaceMemberPath(property) : runnerMemberPath(inner, property)

const pathOfMemberWithName = (
  member: ESTree.MemberExpression,
  property: string,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined => {
  const inner = bindingPathOf(member.object, env, depth + 1)
  return inner === undefined ? undefined : extendPath(inner, property)
}

const pathOfMember = (
  member: ESTree.MemberExpression,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined => {
  const property = memberNameOf(member)
  return property === undefined ? undefined : pathOfMemberWithName(member, property, env, depth)
}

const pathOfCall = (
  call: ESTree.CallExpression,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined => bindingPathOf(call.callee, env, depth + 1)

const pathOfMaybeCall = (
  node: ESTree.Node,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined => node.type === 'CallExpression' ? pathOfCall(node, env, depth) : undefined

const pathOfNonIdentifier = (
  node: ESTree.Node,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined =>
  node.type === 'MemberExpression'
    ? pathOfMember(node, env, depth)
    : pathOfMaybeCall(node, env, depth)

const pathOfNode = (
  node: ESTree.Node,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined =>
  node.type === 'Identifier'
    ? pathOfIdentifier(node, env, depth)
    : pathOfNonIdentifier(node, env, depth)

const nodeAtPathDepth = (raw: ESTree.Node, depth: number): ESTree.Node | undefined =>
  depth > MAX_PATH_DEPTH ? undefined : unwrapExpression(raw)

const bindingPathOf = (
  raw: ESTree.Node,
  env: BindingEnv,
  depth: number,
): BindingPath | undefined => {
  const node = nodeAtPathDepth(raw, depth)
  return node === undefined ? undefined : pathOfNode(node, env, depth)
}

const blockPathCallee = (path: BindingPath): Callee | undefined =>
  path.chain.length === 0 ? { kind: 'block' } : undefined

const isExcludedMember = (member: string): boolean => NON_BODY_MEMBERS.has(member)

const hasExcludedMember = (chain: readonly string[]): boolean => chain.some(isExcludedMember)

const runnerChainOrExcluded = (chain: readonly string[]): Callee | undefined =>
  hasExcludedMember(chain) ? undefined : { kind: 'runner', chain }

const layeredChainCallee = (chain: readonly string[]): Callee | undefined =>
  chain.includes('layer') ? { kind: 'block' } : runnerChainOrExcluded(chain)

const runnerPathCallee = (path: BindingPath): Callee | undefined =>
  path.kind === 'runner' ? layeredChainCallee(path.chain) : undefined

const calleeFromPath = (path: BindingPath): Callee | undefined =>
  path.kind === 'block' ? blockPathCallee(path) : runnerPathCallee(path)

const calleeOf = (raw: ESTree.Node, env: BindingEnv): Callee | undefined => {
  const path = bindingPathOf(raw, env, 0)
  return path === undefined ? undefined : calleeFromPath(path)
}

const sourceTextOf = (env: RuleEnv, node: ESTree.Node): string =>
  env.context.sourceCode.getText(node).replace(/\s+/gu, ' ').trim()

const isValueArgument = (
  argument: ESTree.CallExpression['arguments'][number] | undefined,
): argument is ESTree.Expression => argument !== undefined && argument.type !== 'SpreadElement'

const subjectNodeOf = (expectCall: ESTree.CallExpression): ESTree.Node | undefined => {
  const argument = expectCall.arguments[0]
  return isValueArgument(argument) ? argument : undefined
}

const subjectTextOf = (subjectNode: ESTree.Node | undefined, env: RuleEnv): string =>
  subjectNode === undefined ? 'value' : sourceTextOf(env, subjectNode)

const matcherCalleeOf = (node: ESTree.CallExpression): ESTree.MemberExpression | undefined =>
  node.callee.type === 'MemberExpression' ? node.callee : undefined

const matcherNameOfNode = (node: ESTree.CallExpression): string | undefined => {
  const callee = matcherCalleeOf(node)
  return callee === undefined ? undefined : memberNameOf(callee)
}

const isNotMember = (member: ESTree.MemberExpression): boolean => memberNameOf(member) === 'not'

const negatedOf = (node: ESTree.Node): boolean => {
  if (node.type !== 'MemberExpression') return false
  return negatedMember(node)
}

const negatedMember = (member: ESTree.MemberExpression): boolean =>
  isNotMember(member) ? true : negatedOf(member.object)

const negatedOfNode = (node: ESTree.CallExpression): boolean => {
  const callee = matcherCalleeOf(node)
  return callee === undefined ? false : negatedOf(callee)
}

const unnegatedName = (name: string | undefined, negated: boolean): string | undefined => negated ? undefined : name

const equalityExpectedAllowed = (name: string | undefined, negated: boolean): boolean => {
  const target = unnegatedName(name, negated)
  return target === undefined ? false : EQUALITY_MATCHERS.has(target)
}

const argumentTextOf = (
  argument: ESTree.CallExpression['arguments'][number] | undefined,
  env: RuleEnv,
): string | undefined => isValueArgument(argument) ? sourceTextOf(env, argument) : undefined

const expectedOf = (
  node: ESTree.CallExpression,
  matcherName: string | undefined,
  negated: boolean,
  env: RuleEnv,
): string | undefined =>
  equalityExpectedAllowed(matcherName, negated)
    ? argumentTextOf(node.arguments[0], env)
    : undefined

const checkInfoOf = (node: ESTree.CallExpression, env: RuleEnv): CheckInfo | undefined => {
  const expectCall = expectCallOf(node)
  return expectCall === undefined ? undefined : buildCheckInfo(node, expectCall, env)
}

const buildCheckInfo = (
  node: ESTree.CallExpression,
  expectCall: ESTree.CallExpression,
  env: RuleEnv,
): CheckInfo => {
  const subjectNode = subjectNodeOf(expectCall)
  const matcherName = matcherNameOfNode(node)
  const negated = negatedOfNode(node)
  return {
    node,
    subject: subjectTextOf(subjectNode, env),
    subjectNode,
    expected: expectedOf(node, matcherName, negated, env),
  }
}

const identifierFieldOf = (check: CheckInfo): ReplacementField | undefined => {
  const node = check.subjectNode
  return isIdentifierNode(node)
    ? {
      key: node.name,
      value: node.name,
      shorthand: true,
      expected: check.expected,
    }
    : undefined
}

const identifierPropertyName = (property: ESTree.Node): string | undefined =>
  isIdentifierNode(property) ? property.name : undefined

const staticPropertyNameOf = (member: ESTree.MemberExpression): string | undefined =>
  member.computed ? undefined : identifierPropertyName(member.property)

const staticMemberField = (
  member: ESTree.MemberExpression,
  check: CheckInfo,
): ReplacementField | undefined => {
  const key = staticPropertyNameOf(member)
  return key === undefined
    ? undefined
    : { key, value: check.subject, shorthand: false, expected: check.expected }
}

const memberFieldOf = (check: CheckInfo): ReplacementField | undefined => {
  const member = memberExpressionOf(check.subjectNode)
  return member === undefined ? undefined : staticMemberField(member, check)
}

const genericFieldOf = (check: CheckInfo, index: number): ReplacementField => ({
  key: `subject${index + 1}`,
  value: check.subject,
  shorthand: false,
  expected: check.expected,
})

const nonIdentifierFieldOf = (check: CheckInfo, index: number): ReplacementField =>
  memberFieldOf(check) ?? genericFieldOf(check, index)

const fieldOf = (check: CheckInfo, index: number): ReplacementField => {
  const identifier = identifierFieldOf(check)
  return identifier === undefined ? nonIdentifierFieldOf(check, index) : identifier
}

const fallbackFieldKey = (index: number, attempt: number): string =>
  attempt === 0 ? `subject${index + 1}` : `subject${index + 1}_${attempt}`

const nextFallbackKey = (
  fields: ReadonlyMap<string, ReplacementField>,
  index: number,
  attempt: number,
): string => {
  const candidate = fallbackFieldKey(index, attempt)
  return fields.has(candidate) ? nextFallbackKey(fields, index, attempt + 1) : candidate
}

const fieldKeyIn = (
  fields: ReadonlyMap<string, ReplacementField>,
  field: ReplacementField,
  index: number,
): string => fields.has(field.key) ? nextFallbackKey(fields, index, 0) : field.key

const withKey = (field: ReplacementField, key: string): ReplacementField =>
  key === field.key ? field : { ...field, key, shorthand: false }

const fieldsOf = (checks: readonly CheckInfo[]): ReadonlyMap<string, ReplacementField> => {
  const fields = new Map<string, ReplacementField>()
  checks.forEach((check, index) => {
    const field = fieldOf(check, index)
    const key = fieldKeyIn(fields, field, index)
    fields.set(key, withKey(field, key))
  })
  return fields
}

const fieldActualText = (field: ReplacementField): string =>
  field.shorthand ? field.key : `${field.key}: ${field.value}`

const fieldExpectedText = (field: ReplacementField): string => `${field.key}: ${field.expected ?? '...'}`

const replacementOf = (checks: readonly CheckInfo[]): string => {
  const fields = [...fieldsOf(checks).values()]
  const actual = fields.map(fieldActualText).join(', ')
  const expected = fields.map(fieldExpectedText).join(', ')
  return `expect({ ${actual} }).toEqual({ ${expected} })`
}

const subjectsText = (checks: readonly CheckInfo[]): string =>
  checks.map((check) => `expect(${check.subject})`).join(', ')

const secondActual = (current: CheckInfo, previous: readonly CheckInfo[]): string =>
  `a second check expect(${current.subject}) after ${subjectsText(previous)} with no non-check yield between them`

const secondData = (current: CheckInfo, previous: readonly CheckInfo[]): MessageData => ({
  name: SECOND_CHECK_NAME,
  expected: SECOND_CHECK_EXPECTED,
  actual: secondActual(current, previous),
  fix: replacementOf([...previous, current]),
})

const reportOnce = (
  env: RuleEnv,
  node: ESTree.Node,
  messageId: MessageIds,
  data: MessageData,
): void => {
  if (env.reported.has(node)) return
  env.reported.add(node)
  env.context.report({ node, messageId, data })
}

const reportSecond = (current: CheckInfo, previous: readonly CheckInfo[], env: RuleEnv): void =>
  reportOnce(env, current.node, 'secondCheck', secondData(current, previous))

const loopFixText = (collection: string | undefined): string =>
  `assert the whole array once: expect(${
    collection ?? 'array'
  }).toEqual([...]); for several inputs: it.each(rows)(name, function* (row, { expect }) { ... })`

const loopWhereText = (loop: LoopContext, collection: string): string =>
  loop.kind === 'loop' ? `a loop over ${collection}` : `a ${loop.kind} callback over ${collection}`

const loopCollectionText = (loop: LoopContext): string => loop.collection ?? 'the array'

const loopData = (current: CheckInfo, loop: LoopContext): MessageData => ({
  name: LOOP_CHECK_NAME,
  expected: LOOP_CHECK_EXPECTED,
  actual: `expect(${current.subject}) inside ${loopWhereText(loop, loopCollectionText(loop))}`,
  fix: loopFixText(loop.collection),
})

const reportLoop = (current: CheckInfo, loop: LoopContext, env: RuleEnv): void =>
  reportOnce(env, current.node, 'loopCheck', loopData(current, loop))

const reportConflict = (info: CheckInfo, state: ScanState, env: ScanEnv): void => {
  if (env.loop === undefined) reportSecond(info, state, env)
  else reportLoop(info, env.loop, env)
}

const reportExistingState = (info: CheckInfo, state: ScanState, env: ScanEnv): void => {
  if (state.length === 0) return
  reportConflict(info, state, env)
}

const recordInfo = (info: CheckInfo, state: ScanState, env: ScanEnv): ScanState => {
  reportExistingState(info, state, env)
  return [...state, info]
}

const recordCheck = (node: ESTree.CallExpression, state: ScanState, env: ScanEnv): ScanState => {
  const info = checkInfoOf(node, env)
  return info === undefined ? state : recordInfo(info, state, env)
}

const withLoop = (env: ScanEnv, loop: LoopContext | undefined): ScanEnv => ({ ...env, loop })

const withoutDriverSteps = (env: ScanEnv): ScanEnv => ({ ...env, driverSteps: false })

const scanStatements = (
  statements: readonly StatementLike[],
  state: ScanState,
  env: ScanEnv,
): ScanState => statements.reduce((current, statement) => scanStatement(statement, current, env), state)

const scanLoop = (
  body: StatementLike,
  state: ScanState,
  loop: LoopContext,
  env: ScanEnv,
): ScanState => {
  const bodyEnv = withLoop(env, loop)
  const first = scanStatement(body, state, bodyEnv)
  scanStatement(body, first, bodyEnv)
  return first === state ? state : []
}

const scanForIterable = (
  statement: ESTree.ForOfStatement | ESTree.ForInStatement,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const before = scanExpression(statement.right, state, env, false)
  return scanLoop(
    statement.body,
    before,
    { kind: 'loop', collection: sourceTextOf(env, statement.right) },
    env,
  )
}

const isLengthMember = (node: ESTree.Node): node is ESTree.MemberExpression =>
  isMemberExpressionNode(node) && memberNameOf(node) === 'length'

const lengthObjectOf = (node: ESTree.Node, env: RuleEnv): string | undefined =>
  isLengthMember(node) ? sourceTextOf(env, unwrapExpression(node.object)) : undefined

const sidesLengthObject = (
  test: { readonly left: ESTree.Node; readonly right: ESTree.Node },
  env: RuleEnv,
): string | undefined => lengthObjectOf(test.left, env) ?? lengthObjectOf(test.right, env)

const binaryLengthObject = (
  test: ESTree.Node,
  env: RuleEnv,
): string | undefined => test.type === 'BinaryExpression' ? sidesLengthObject(test, env) : undefined

const collectionFromTest = (test: ESTree.Expression | null, env: RuleEnv): string | undefined =>
  test === null ? undefined : binaryLengthObject(test, env)

const scanForInitValue = (
  init: ESTree.VariableDeclaration | ESTree.Expression,
  state: ScanState,
  env: ScanEnv,
): ScanState =>
  init.type === 'VariableDeclaration'
    ? scanStatement(init, state, env)
    : scanExpression(init, state, env, false)

const scanForInit = (
  init: ESTree.ForStatement['init'],
  state: ScanState,
  env: ScanEnv,
): ScanState => init === null ? state : scanForInitValue(init, state, env)

const scanForTest = (test: ESTree.Expression | null, state: ScanState, env: ScanEnv): ScanState =>
  test === null ? state : scanExpression(test, state, env, false)

const scanForStatement = (
  statement: ESTree.ForStatement,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const initialized = scanForInit(statement.init, state, env)
  const tested = scanForTest(statement.test, initialized, env)
  return scanLoop(
    statement.body,
    tested,
    { kind: 'loop', collection: collectionFromTest(statement.test, env) },
    env,
  )
}

const scanWhileStatement = (
  statement: ESTree.WhileStatement,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const before = scanExpression(statement.test, state, env, false)
  return scanLoop(statement.body, before, { kind: 'loop', collection: undefined }, env)
}

const scanDoWhileStatement = (
  statement: ESTree.DoWhileStatement,
  state: ScanState,
  env: ScanEnv,
): ScanState => scanLoop(statement.body, state, { kind: 'loop', collection: undefined }, env)

const optionalBranchState = (
  branch: ESTree.Statement | null,
  state: ScanState,
  env: ScanEnv,
): ScanState => branch === null ? state : scanStatement(branch, state, env)

const bothMatch = (base: ScanState, left: ScanState, right: ScanState): boolean =>
  sameState(base, left) && sameState(base, right)

const mergeIfStates = (base: ScanState, left: ScanState, right: ScanState): ScanState =>
  bothMatch(base, left, right) ? base : []

const scanIfStatement = (
  statement: ESTree.IfStatement,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const afterTest = scanExpression(statement.test, state, env, false)
  const consequent = scanStatement(statement.consequent, afterTest, env)
  const alternate = optionalBranchState(statement.alternate, afterTest, env)
  return mergeIfStates(afterTest, consequent, alternate)
}

const scanSwitchCase = (
  switchCase: ESTree.SwitchCase,
  afterTest: ScanState,
  env: ScanEnv,
): ScanState => scanStatements(switchCase.consequent, afterTest, env)

const switchCaseResults = (
  statement: ESTree.SwitchStatement,
  afterTest: ScanState,
  env: ScanEnv,
): readonly ScanState[] => statement.cases.map((switchCase) => scanSwitchCase(switchCase, afterTest, env))

const allCasesMatch = (base: ScanState, results: readonly ScanState[]): boolean =>
  results.every((result) => sameState(base, result))

const mergeSwitchStates = (base: ScanState, results: readonly ScanState[]): ScanState =>
  allCasesMatch(base, results) ? base : []

const scanSwitchStatement = (
  statement: ESTree.SwitchStatement,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const afterTest = scanExpression(statement.discriminant, state, env, false)
  return mergeSwitchStates(afterTest, switchCaseResults(statement, afterTest, env))
}

const scanCatchClause = (
  handler: ESTree.CatchClause | null,
  state: ScanState,
  env: ScanEnv,
): ScanState => handler === null ? state : scanStatement(handler.body, state, env)

const scanFinalizer = (
  finalizer: ESTree.BlockStatement | null,
  state: ScanState,
  env: ScanEnv,
): ScanState => finalizer === null ? state : scanStatement(finalizer, state, env)

const scanTryStatement = (
  statement: ESTree.TryStatement,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const afterBlock = scanStatement(statement.block, state, env)
  scanCatchClause(statement.handler, state, env)
  return scanFinalizer(statement.finalizer, afterBlock, env)
}

const argumentState = (
  argument: ESTree.Expression | null,
  state: ScanState,
  env: ScanEnv,
): ScanState => argument === null ? state : scanExpression(argument, state, env, false)

const blockStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'BlockStatement' ? scanStatements(statement.body, state, env) : state

const expressionStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'ExpressionStatement'
    ? scanExpression(statement.expression, state, env, false)
    : state

const scanDeclarator = (
  declarator: ESTree.VariableDeclarator,
  state: ScanState,
  env: ScanEnv,
): ScanState => declarator.init === null ? state : scanExpression(declarator.init, state, env, false)

const variableStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'VariableDeclaration'
    ? statement.declarations.reduce(
      (current, declarator) => scanDeclarator(declarator, current, env),
      state,
    )
    : state

const ifStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'IfStatement' ? scanIfStatement(statement, state, env) : state

const forInStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'ForInStatement' ? scanForIterable(statement, state, env) : state

const forOfStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'ForOfStatement' ? scanForIterable(statement, state, env) : state

const forStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'ForStatement' ? scanForStatement(statement, state, env) : state

const whileStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'WhileStatement' ? scanWhileStatement(statement, state, env) : state

const doWhileStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'DoWhileStatement' ? scanDoWhileStatement(statement, state, env) : state

const labeledStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'LabeledStatement' ? scanStatement(statement.body, state, env) : state

const switchStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'SwitchStatement' ? scanSwitchStatement(statement, state, env) : state

const tryStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'TryStatement' ? scanTryStatement(statement, state, env) : state

const returnStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'ReturnStatement' ? argumentState(statement.argument, state, env) : state

const throwStatement: StatementHandler = (statement, state, env) =>
  statement.type === 'ThrowStatement' ? argumentState(statement.argument, state, env) : state

const STATEMENT_HANDLERS: ReadonlyMap<string, StatementHandler> = new Map([
  handlerEntry('BlockStatement', blockStatement),
  handlerEntry('ExpressionStatement', expressionStatement),
  handlerEntry('VariableDeclaration', variableStatement),
  handlerEntry('IfStatement', ifStatement),
  handlerEntry('ForInStatement', forInStatement),
  handlerEntry('ForOfStatement', forOfStatement),
  handlerEntry('ForStatement', forStatement),
  handlerEntry('WhileStatement', whileStatement),
  handlerEntry('DoWhileStatement', doWhileStatement),
  handlerEntry('LabeledStatement', labeledStatement),
  handlerEntry('SwitchStatement', switchStatement),
  handlerEntry('TryStatement', tryStatement),
  handlerEntry('ReturnStatement', returnStatement),
  handlerEntry('ThrowStatement', throwStatement),
])

const scanStatement = (
  statement: StatementLike,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const handler = STATEMENT_HANDLERS.get(statement.type)
  return handler === undefined ? state : handler(statement, state, env)
}

const scanYieldArgument = (
  argument: ESTree.Expression,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const node = unwrapExpression(argument)
  return isExpectCheckCall(node)
    ? recordCheck(node, state, env)
    : scanNonCheckYield(argument, state, env)
}

const scanNonCheckYield = (
  argument: ESTree.Expression,
  state: ScanState,
  env: ScanEnv,
): ScanState =>
  env.driverSteps
    ? scanExpression(argument, [], env, true)
    : scanExpression(argument, state, env, true)

const scanYield = (
  node: ESTree.YieldExpression,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const argument = node.argument
  return argument === null ? state : scanYieldArgument(argument, state, env)
}

const registerableCheck = (nested: boolean, env: ScanEnv): boolean => nested || env.loop !== undefined

const scanCheckCall = (
  node: ESTree.CallExpression,
  state: ScanState,
  env: ScanEnv,
  nested: boolean,
): ScanState => registerableCheck(nested, env) ? recordCheck(node, state, env) : state

const scanChildren = (
  node: ESTree.Node,
  state: ScanState,
  env: ScanEnv,
  nested: boolean,
): ScanState =>
  childrenOf(node, env.visitorKeys).reduce(
    (current, child) => scanExpression(child, current, env, nested),
    state,
  )

const scanNonFunctionNode = (
  node: ESTree.Node,
  state: ScanState,
  env: ScanEnv,
  nested: boolean,
): ScanState =>
  isExpectCheckCall(node)
    ? scanCheckCall(node, state, env, nested)
    : scanChildren(node, state, env, nested)

const scanFunctionNode = (
  node: ESTree.ArrowFunctionExpression | ESTree.Function,
  state: ScanState,
  env: ScanEnv,
  nested: boolean,
): ScanState => nested ? scanFunctionBody(node, state, env) : state

const scanNonYieldNode = (
  node: ESTree.Node,
  state: ScanState,
  env: ScanEnv,
  nested: boolean,
): ScanState =>
  isFunctionNode(node)
    ? scanFunctionNode(node, state, env, nested)
    : scanNonFunctionNode(node, state, env, nested)

const scanNode = (
  node: ESTree.Node,
  state: ScanState,
  env: ScanEnv,
  nested: boolean,
): ScanState =>
  node.type === 'YieldExpression'
    ? scanYield(node, state, env)
    : scanNonYieldNode(node, state, env, nested)

const scanExpression = (
  raw: ESTree.Node,
  state: ScanState,
  env: ScanEnv,
  nested: boolean,
): ScanState => scanNode(unwrapExpression(raw), state, env, nested)

const isBlockFunctionBody = (
  body: ESTree.FunctionBody | ESTree.Expression,
): body is ESTree.FunctionBody => body.type === 'BlockStatement'

const scanFunctionBodyBlock = (
  body: ESTree.FunctionBody | ESTree.Expression,
  state: ScanState,
  env: ScanEnv,
): ScanState =>
  isBlockFunctionBody(body)
    ? scanStatements(body.body, state, withoutDriverSteps(env))
    : scanExpression(body, state, withoutDriverSteps(env), true)

const scanFunctionBody = (
  fn: ESTree.ArrowFunctionExpression | ESTree.Function,
  state: ScanState,
  env: ScanEnv,
): ScanState => {
  const body = fn.body
  return body === null ? state : scanFunctionBodyBlock(body, state, env)
}

const isExpectCheckCall = (node: ESTree.Node): node is ESTree.CallExpression =>
  node.type === 'CallExpression' && expectCallOf(node) !== undefined

const sameState = (left: ScanState, right: ScanState): boolean =>
  left.length === right.length && left.every((check, index) => check === right[index])

const loopCalleeName = (callee: ESTree.CallExpression['callee']): string | undefined =>
  callee.type === 'Identifier' ? callee.name : calleeMemberName(callee)

const calleeMemberName = (callee: ESTree.CallExpression['callee']): string | undefined =>
  callee.type === 'MemberExpression' ? memberNameOf(callee) : undefined

const loopKindOfCall = (call: ESTree.CallExpression): LoopKind | undefined => {
  const name = loopCalleeName(call.callee)
  return name === undefined ? undefined : LOOP_KINDS.get(name)
}

const argumentTextAt = (
  call: ESTree.CallExpression,
  index: number,
  env: RuleEnv,
): string | undefined => {
  const argument = call.arguments[index]
  return argument === undefined ? undefined : sourceTextOf(env, argument)
}

const hasFunctionSecondArgument = (call: ESTree.CallExpression): boolean => isFunctionNode(call.arguments[1])

const memberCollectionOf = (
  call: ESTree.CallExpression,
  callee: ESTree.MemberExpression,
  env: RuleEnv,
): string | undefined =>
  hasFunctionSecondArgument(call)
    ? argumentTextAt(call, 0, env)
    : sourceTextOf(env, callee.object)

const collectionOfCall = (call: ESTree.CallExpression, env: RuleEnv): string | undefined => {
  const callee = call.callee
  return callee.type === 'MemberExpression'
    ? memberCollectionOf(call, callee, env)
    : argumentTextAt(call, 0, env)
}

const loopOfCall = (call: ESTree.CallExpression, env: RuleEnv): LoopContext | undefined => {
  const kind = loopKindOfCall(call)
  return kind === undefined
    ? undefined
    : { kind, collection: collectionOfCall(call, env) }
}

const loopCheckInfoOf = (node: ESTree.Node, env: RuleEnv): CheckInfo | undefined =>
  node.type === 'CallExpression' ? checkInfoOf(node, env) : undefined

const reportLoopCheck = (node: ESTree.Node, loop: LoopContext, env: RuleEnv): void => {
  const info = loopCheckInfoOf(node, env)
  if (info !== undefined) reportLoop(info, loop, env)
}

const reportLoopWhenInLoop = (
  node: ESTree.Node,
  loop: LoopContext | undefined,
  env: RuleEnv,
): void => {
  if (loop === undefined) return
  reportLoopCheck(node, loop, env)
}

const loopOfCallOr = (
  call: ESTree.CallExpression,
  current: LoopContext | undefined,
  env: RuleEnv,
): LoopContext | undefined => {
  const found = loopOfCall(call, env)
  return found === undefined ? current : found
}

const loopForNode = (
  node: ESTree.Node,
  current: LoopContext | undefined,
  env: RuleEnv,
): LoopContext | undefined => node.type === 'CallExpression' ? loopOfCallOr(node, current, env) : current

const isArgumentOfCall = (node: ESTree.Node, child: ESTree.Node): boolean =>
  node.type === 'CallExpression'
    ? node.arguments.some((argument) => argument === child)
    : false

const isFunctionArgumentOf = (node: ESTree.Node, child: ESTree.Node): boolean =>
  isArgumentOfCall(node, child) && isFunctionNode(child)

const childLoopOf = (
  node: ESTree.Node,
  child: ESTree.Node,
  next: LoopContext | undefined,
  current: LoopContext | undefined,
): LoopContext | undefined => isFunctionArgumentOf(node, child) ? next : current

const walkCallbackChecks = (
  node: ESTree.Node,
  loop: LoopContext | undefined,
  env: RuleEnv,
): void => {
  reportLoopWhenInLoop(node, loop, env)
  const next = loopForNode(node, loop, env)
  for (const child of childrenOf(node, env.visitorKeys)) {
    walkCallbackChecks(child, childLoopOf(node, child, next, loop), env)
  }
}

const reportCallbackChecks = (root: ESTree.Node, env: RuleEnv): void => walkCallbackChecks(root, undefined, env)

const generatedBodyOf = (node: ESTree.Node): FunctionExpressionNode | undefined =>
  isGeneratorFunctionNode(node) ? node : undefined

const generatedBodyList = (
  argument: ESTree.CallExpression['arguments'][number],
): readonly FunctionExpressionNode[] => {
  const body = generatedBodyOf(argument)
  return body === undefined ? [] : [body]
}

const rerunBodyOf = (
  node: ESTree.CallExpression,
  env: RuleEnv,
): FunctionExpressionNode | undefined => {
  const read = propOptionOf(node, 'rerun', env.getScope)
  return read._tag === 'Found' ? generatedBodyOf(read.node) : undefined
}

const rerunBodyList = (
  node: ESTree.CallExpression,
  env: RuleEnv,
): readonly FunctionExpressionNode[] => {
  const body = rerunBodyOf(node, env)
  return body === undefined ? [] : [body]
}

const bodyFunctionsOf = (
  node: ESTree.CallExpression,
  env: RuleEnv,
): readonly FunctionExpressionNode[] =>
  node.arguments
    .flatMap((argument) => generatedBodyList(argument))
    .concat(rerunBodyList(node, env))

const markAnalyzed = (body: FunctionExpressionNode, env: RuleEnv): boolean => {
  if (env.analyzed.has(body)) return false
  env.analyzed.add(body)
  return true
}

const analyzeBodyBlock = (body: FunctionExpressionNode, env: RuleEnv): void => {
  const block = body.body
  if (block === null) return
  reportCallbackChecks(block, env)
  scanStatements(block.body, [], { ...env, loop: undefined, driverSteps: true })
}

const analyzeBody = (body: FunctionExpressionNode, env: RuleEnv): void => {
  if (!markAnalyzed(body, env)) return
  analyzeBodyBlock(body, env)
}

const analyzeRunnerCall = (node: ESTree.CallExpression, env: RuleEnv): void => {
  bodyFunctionsOf(node, env).forEach((body) => analyzeBody(body, env))
}

const recordBlockCallback = (node: ESTree.CallExpression, env: RuleEnv): void => {
  node.arguments.filter(isFunctionNode).forEach((argument) => {
    env.blockFunctions.add(argument)
  })
}

const visitCallee = (node: ESTree.CallExpression, callee: Callee, env: RuleEnv): void => {
  if (callee.kind === 'block') {
    recordBlockCallback(node, env)
    return
  }
  analyzeRunnerCall(node, env)
}

const visitCall = (node: ESTree.CallExpression, env: RuleEnv): void => {
  const callee = calleeOf(node.callee, env)
  if (callee === undefined) return
  visitCallee(node, callee, env)
}

export const oneCheckPerState = defineRule({
  meta,
  create(context: Context) {
    const env: RuleEnv = {
      context,
      filename: context.filename,
      getScope: (node) => context.sourceCode.getScope(node),
      visitorKeys: context.sourceCode.visitorKeys,
      bindings: importedBindingsOf(context.sourceCode.ast, context.filename),
      blockFunctions: new Set<ESTree.Node>(),
      reported: new Set<ESTree.Node>(),
      analyzed: new Set<ESTree.Node>(),
    }
    return {
      CallExpression(node: ESTree.CallExpression) {
        visitCall(node, env)
      },
    }
  },
})
