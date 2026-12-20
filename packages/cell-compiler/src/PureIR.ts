import { dual } from 'effect/Function'
import {
  type ArrowFunction,
  type AsExpression,
  type CallExpression,
  type ClassDeclaration,
  type DeclarationBase,
  type ElementAccessExpression,
  type FunctionDeclaration,
  type FunctionExpression,
  type Identifier,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConstructorDeclaration,
  isElementAccessExpression,
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isNewExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isStringLiteral,
  isTypeReferenceNode,
  type MethodDeclaration,
  type NewExpression,
  type Node,
  type ObjectLiteralExpression,
  type PrefixUnaryExpression,
  type PropertyAccessExpression,
  type PropertyAssignment,
  type SourceFile,
  SyntaxKind,
  type VariableDeclaration,
} from 'tsrs/ast'
import { toRootedFilePath } from 'tsrs/path'
import { type Project, type Symbol, SymbolFlags } from 'tsrs/sync'
import type { CompilerDiagnostic, SourceSpan } from './Manifest.schema.js'

export interface PureCandidate {
  readonly name: string
  readonly call: CallExpression
  readonly sourceFile: SourceFile
  readonly sourcePath: string
}

export interface PureSymbol {
  readonly symbol: string
  readonly sourcePath: string
  readonly sourceSpan: SourceSpan
  readonly schema: boolean
}

export interface PureRoot {
  readonly symbols: ReadonlyArray<PureSymbol>
  readonly schemas: ReadonlyArray<PureSymbol>
}

export interface PureValidation {
  readonly diagnostics: ReadonlyArray<CompilerDiagnostic>
  readonly roots: ReadonlyMap<string, PureRoot>
}

export const pureRootKey = (candidate: PureCandidate): string =>
  `${candidate.sourcePath}:${candidate.call.getStart(candidate.sourceFile)}`

type FunctionNode = ArrowFunction | FunctionDeclaration | FunctionExpression | MethodDeclaration
type Chain = ReadonlyArray<string>
type ObjectProperty = ObjectLiteralExpression['properties'][number]
type Declaration = Symbol['declarations'][number]
type AstNode = Node | DeclarationBase

const benignGlobals: ReadonlySet<string> = new Set([
  'Array',
  'BigInt',
  'Boolean',
  'Error',
  'Infinity',
  'JSON',
  'Map',
  'Math',
  'NaN',
  'Number',
  'Object',
  'RangeError',
  'RegExp',
  'Set',
  'String',
  'Symbol',
  'TypeError',
  'WeakMap',
  'WeakSet',
  'decodeURIComponent',
  'encodeURIComponent',
  'isFinite',
  'isNaN',
  'parseFloat',
  'parseInt',
  'undefined',
])
const ioGlobals: ReadonlySet<string> = new Set([
  'Deno',
  'clearInterval',
  'clearTimeout',
  'console',
  'fetch',
  'process',
  'queueMicrotask',
  'require',
  'setImmediate',
  'setInterval',
  'setTimeout',
])
const mutatingMethods: ReadonlySet<string> = new Set([
  'copyWithin',
  'delete',
  'fill',
  'pop',
  'push',
  'reverse',
  'set',
  'shift',
  'sort',
  'splice',
  'unshift',
  'add',
  'apply',
  'assign',
  'call',
  'clear',
  'defineProperty',
  'setPrototypeOf',
])
const assignmentOperators: ReadonlySet<number> = new Set([
  SyntaxKind.EqualsToken,
  SyntaxKind.PlusEqualsToken,
  SyntaxKind.MinusEqualsToken,
  SyntaxKind.AsteriskEqualsToken,
  SyntaxKind.AsteriskAsteriskEqualsToken,
  SyntaxKind.SlashEqualsToken,
  SyntaxKind.PercentEqualsToken,
  SyntaxKind.LessThanLessThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken,
  SyntaxKind.AmpersandEqualsToken,
  SyntaxKind.BarEqualsToken,
  SyntaxKind.CaretEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
])
const typeOnlyDeclarations: ReadonlySet<number> = new Set([
  SyntaxKind.InterfaceDeclaration,
  SyntaxKind.Parameter,
  SyntaxKind.PropertySignature,
  SyntaxKind.TypeAliasDeclaration,
  SyntaxKind.TypeParameter,
])
const traversablePureNodes: ReadonlySet<number> = new Set([
  SyntaxKind.ArrayLiteralExpression,
  SyntaxKind.BigIntLiteral,
  SyntaxKind.Block,
  SyntaxKind.CallExpression,
  SyntaxKind.ComputedPropertyName,
  SyntaxKind.ConditionalExpression,
  SyntaxKind.Constructor,
  SyntaxKind.ExpressionStatement,
  SyntaxKind.FalseKeyword,
  SyntaxKind.IfStatement,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.NullKeyword,
  SyntaxKind.NumericLiteral,
  SyntaxKind.ObjectLiteralExpression,
  SyntaxKind.ParenthesizedExpression,
  SyntaxKind.PrefixUnaryExpression,
  SyntaxKind.PropertyAccessExpression,
  SyntaxKind.PropertyAssignment,
  SyntaxKind.PropertyDeclaration,
  SyntaxKind.RegularExpressionLiteral,
  SyntaxKind.ReturnStatement,
  SyntaxKind.ShorthandPropertyAssignment,
  SyntaxKind.SpreadAssignment,
  SyntaxKind.SpreadElement,
  SyntaxKind.StringLiteral,
  SyntaxKind.TemplateExpression,
  SyntaxKind.TemplateHead,
  SyntaxKind.TemplateMiddle,
  SyntaxKind.TemplateSpan,
  SyntaxKind.TemplateTail,
  SyntaxKind.TrueKeyword,
  SyntaxKind.TypeOfExpression,
  SyntaxKind.VariableDeclaration,
  SyntaxKind.VariableDeclarationList,
  SyntaxKind.VariableStatement,
  SyntaxKind.VoidExpression,
])
const schemaConfigurationNames: ReadonlySet<string> = new Set(['command', 'decision', 'error'])
const schemaConstructorNames: ReadonlySet<string> = new Set(['TaggedClass', 'TaggedError'])

const portablePath = (path: string): string => path.split('\\').join('/')
const localPath = (path: string): boolean =>
  [
    /\.(?:cts|mts|tsx?)$/.test(path),
    !/(?:^|\/)node_modules(?:\/|$)/.test(portablePath(path)),
    !/\.d\.(?:cts|mts|ts)$/.test(path),
    !effectPath(path),
  ].every(Boolean)
const effectPath = (path: string): boolean => {
  const normalized = portablePath(path)
  const workspacePackage = [
    /(?:^|\/)packages\/effect-cell-types\//.test(normalized),
    !normalized.includes('/node_modules/'),
  ].every(Boolean)
  return [
    /(?:^|\/)node_modules\/effect\//.test(normalized),
    /(?:^|\/)node_modules\/@systemfsoftware\/effect-cell-types\//.test(normalized),
    workspacePackage,
  ].some(Boolean)
}
const compareText = (left: string, right: string): number => left.localeCompare(right)

const resolveSymbol = (project: Project, symbol: Symbol): Symbol =>
  (symbol.flags & SymbolFlags.Alias) === 0 ? symbol : project.checker.getAliasedSymbol(symbol)

const shorthandIdentifierSymbol = (project: Project, node: Identifier): Symbol | undefined =>
  isShorthandPropertyAssignment(node.parent)
    ? project.checker.getShorthandAssignmentValueSymbol(node.parent)
    : project.checker.getSymbolAtLocation(node)
const identifierSymbol = (project: Project, node: Node): Symbol | undefined =>
  isIdentifier(node) ? shorthandIdentifierSymbol(project, node) : project.checker.getSymbolAtLocation(node)
const resolveOptionalSymbol = (project: Project, symbol: Symbol | undefined): Symbol | undefined =>
  symbol === undefined ? undefined : resolveSymbol(project, symbol)
const symbolAt = (project: Project, node: Node): Symbol | undefined =>
  resolveOptionalSymbol(project, identifierSymbol(project, node))
const declarationsOf = (project: Project, node: Node): ReadonlyArray<Symbol> => {
  const symbol = symbolAt(project, node)
  return symbol === undefined ? [] : [symbol]
}
const localDeclarations = (project: Project, node: Node): ReadonlyArray<Declaration> =>
  declarationsOf(project, node).flatMap((symbol) =>
    symbol.declarations.filter((declaration) => localPath(declaration.path))
  )

const expressionSymbol = (project: Project, node: Node): Symbol | undefined => {
  if (isCallExpression(node)) return expressionSymbol(project, node.expression)
  return symbolAt(project, node)
}
const typeReferenceSymbol = (project: Project, node: Node): Symbol | undefined =>
  isTypeReferenceNode(node) ? symbolAt(project, node.typeName) : symbolAt(project, node)
const heritageSymbol = (project: Project, node: Node): Symbol | undefined =>
  isExpressionWithTypeArguments(node) ? expressionSymbol(project, node.expression) : typeReferenceSymbol(project, node)
const isSchemaSymbol = (symbol: Symbol): boolean =>
  [
    schemaConstructorNames.has(symbol.name),
    symbol.declarations.some((declaration) => effectPath(declaration.path)),
  ].every(Boolean)
const isSchemaHeritage = (project: Project, type: Node): boolean => {
  const symbol = heritageSymbol(project, type)
  return symbol !== undefined && isSchemaSymbol(symbol)
}
const heritageTypes = (node: ClassDeclaration): ReadonlyArray<Node> =>
  (node.heritageClauses ?? []).flatMap((clause) => clause.types)
const isClassDeclarationBase = (node: AstNode): node is ClassDeclaration => node.kind === SyntaxKind.ClassDeclaration
const isSchemaClass = (project: Project, node: AstNode): node is ClassDeclaration =>
  isClassDeclarationBase(node) && heritageTypes(node).some((type) => isSchemaHeritage(project, type))

const stringElementName = (node: ElementAccessExpression): string | undefined =>
  isStringLiteral(node.argumentExpression) ? node.argumentExpression.text : undefined
const elementStringName = (node: Node): string | undefined =>
  isElementAccessExpression(node) ? stringElementName(node) : undefined
const memberName = (node: Node): string | undefined =>
  isPropertyAccessExpression(node) ? node.name.text : elementStringName(node)
const isMathRandom = (symbol: string, member: string | undefined): boolean => symbol === 'Math' && member === 'random'
const isDateNow = (symbol: string, member: string | undefined): boolean => symbol === 'Date' && member === 'now'
const mathAmbient = (symbol: string, member: string | undefined): string | undefined =>
  isMathRandom(symbol, member) ? 'ambient-randomness' : undefined
const dateAmbient = (symbol: string, member: string | undefined): string | undefined =>
  isDateNow(symbol, member) ? 'ambient-clock' : undefined
const ambientForSymbol = (symbol: string, member: string | undefined): string | undefined =>
  mathAmbient(symbol, member) ?? dateAmbient(symbol, member)

const unwrapParentheses = (node: Node): Node => isParenthesizedExpression(node) ? node.expression : node
const unwrapSatisfies = (node: Node): Node => isSatisfiesExpression(node) ? unwrap(node.expression) : node
const unwrap = (node: Node): Node => unwrapSatisfies(unwrapParentheses(node))
const nonLocalAmbientRule = (
  project: Project,
  expression: Node,
  symbol: Symbol,
  member: string | undefined,
): string | undefined =>
  localDeclarations(project, expression).length === 0 ? ambientForSymbol(symbol.name, member) : undefined
const ambientMemberRule = (project: Project, expression: Node, member: string | undefined): string | undefined => {
  const resolved = unwrap(expression)
  const symbol = symbolAt(project, resolved)
  if (symbol === undefined) return undefined
  return nonLocalAmbientRule(project, resolved, symbol, member)
}

const isVariableDeclarationBase = (node: DeclarationBase): node is VariableDeclaration =>
  node.kind === SyntaxKind.VariableDeclaration
const isPropertyAssignmentBase = (node: DeclarationBase): node is PropertyAssignment =>
  node.kind === SyntaxKind.PropertyAssignment
const isFunctionNodeBase = (node: DeclarationBase): node is FunctionNode =>
  [
    SyntaxKind.FunctionDeclaration,
    SyntaxKind.FunctionExpression,
    SyntaxKind.ArrowFunction,
    SyntaxKind.MethodDeclaration,
  ].includes(node.kind)
const propertyInitializer = (node: DeclarationBase): Node | undefined =>
  isPropertyAssignmentBase(node) ? node.initializer : undefined
const declarationInitializer = (node: DeclarationBase): Node | undefined =>
  isVariableDeclarationBase(node) ? node.initializer : propertyInitializer(node)
const resolveLocalDeclaration = (project: Project, declaration: Declaration | undefined): DeclarationBase | undefined =>
  declaration?.resolve(project)
const initializerOfResolved = (resolved: DeclarationBase | undefined): Node | undefined =>
  resolved === undefined ? undefined : declarationInitializer(resolved)
const resolveIdentifierInitializer = (project: Project, identifier: Node): Node => {
  const declaration = localDeclarations(project, identifier)[0]
  const initializer = initializerOfResolved(resolveLocalDeclaration(project, declaration))
  return initializer === undefined ? identifier : resolveLocalExpression(project, initializer)
}
const resolveLocalExpression = (project: Project, expression: Node): Node => {
  const unwrapped = unwrap(expression)
  if (!isIdentifier(unwrapped)) return unwrapped
  return resolveIdentifierInitializer(project, unwrapped)
}
const asObjectLiteral = (node: Node): ObjectLiteralExpression | undefined =>
  isObjectLiteralExpression(node) ? node : undefined
const configurationObject = (project: Project, call: CallExpression): ObjectLiteralExpression | undefined => {
  const argument = call.arguments[0]
  if (argument === undefined) return undefined
  return asObjectLiteral(resolveLocalExpression(project, argument))
}
const nonSpreadName = (node: ObjectProperty) => isSpreadAssignment(node) ? undefined : node.name
const presentIdentifierName = (node: Node): string | undefined => isIdentifier(node) ? node.text : undefined
const namedProperty = (node: ObjectProperty): string | undefined => {
  const name = nonSpreadName(node)
  if (name === undefined) return undefined
  return presentIdentifierName(name)
}
const propertyName = namedProperty
const methodRuntimeValue = (node: ObjectProperty): Node | undefined => isMethodDeclaration(node) ? node : undefined
const shorthandRuntimeValue = (node: ObjectProperty): Node | undefined =>
  isShorthandPropertyAssignment(node) ? node.name : methodRuntimeValue(node)
const propertyRuntimeValue = (node: ObjectProperty): Node | undefined =>
  isPropertyAssignment(node) ? node.initializer : shorthandRuntimeValue(node)
const optionalPropertyRuntimeValue = (node: ObjectProperty | undefined): Node | undefined =>
  node === undefined ? undefined : propertyRuntimeValue(node)
const configurationProperties = (project: Project, call: CallExpression): ReadonlyArray<ObjectProperty> => {
  const configuration = configurationObject(project, call)
  return configuration === undefined ? [] : configuration.properties
}
const decideExpression = (project: Project, call: CallExpression): Node | undefined => {
  const properties = configurationProperties(project, call)
  return optionalPropertyRuntimeValue(properties.find((property) => propertyName(property) === 'decide'))
}
const isFunctionNode = (node: Node): node is FunctionNode =>
  [isArrowFunction, isFunctionDeclaration, isFunctionExpression, isMethodDeclaration].some((predicate) =>
    predicate(node)
  )
const propertyAccessNamePosition = (parent: Node, node: Node): boolean =>
  isPropertyAccessExpression(parent) && parent.name === node
const parentNamePosition = (parent: Node, node: Node): boolean => 'name' in parent && parent.name === node
const declarationNamePosition = (parent: Node, node: Node): boolean =>
  parentNamePosition(parent, node) && !isShorthandPropertyAssignment(parent)
const isReferenceName = (node: Node): boolean =>
  [
    !isTypeReferenceNode(node.parent),
    !propertyAccessNamePosition(node.parent, node),
    !declarationNamePosition(node.parent, node),
  ].every(Boolean)

const replacements: Readonly<Record<string, string>> = {
  'ambient-clock': 'Move the clock into the Effect shell and pass its value into the decision.',
  'ambient-randomness': 'Move randomness into the Effect shell and pass its value into the decision.',
  io: 'Perform I/O in the Effect shell and pass its result into the decision.',
  'unapproved-import': 'Pass the external capability result into the decision; only Effect primitives stay opaque.',
  'dynamic-import': 'Use a static approved import, or load the module in the Effect shell.',
  'dynamic-code': 'Replace dynamic code with a closed pure function.',
  'reflective-construction': 'Construct a known local schema class directly, without constructor traversal.',
  'dynamic-construction': 'Construct only a known local Schema.TaggedClass in decision code.',
  'unchecked-assertion': 'Decode at the boundary or use a checked Schema constructor; only as const is allowed.',
  suppression: 'Remove the suppression and make the decision typecheck without it.',
  async: 'Perform asynchronous work in the Effect shell and pass its result into the decision.',
  mutation: 'Return a new value instead of mutating shared or local containers.',
}
const replacementFor = (rule: string): string =>
  replacements[rule] ?? 'Bind the value to a pure local declaration or pass it into the decision.'
const spanOf = (node: AstNode): SourceSpan => ({
  start: node.getStart(node.getSourceFile()),
  end: node.getEnd(),
})
const directoryPrefix = (root: string): string => root.endsWith('/') ? root : `${root}/`
const relativeSegments = (root: string, path: string): string => {
  const rootSegments = root.split('/')
  const pathSegments = path.split('/')
  const divergence = rootSegments.findIndex((segment, index) => segment !== pathSegments[index])
  const shared = divergence === -1 ? Math.min(rootSegments.length, pathSegments.length) : divergence
  return [...rootSegments.slice(shared).map(() => '..'), ...pathSegments.slice(shared)].join('/')
}
const relativeSourcePath = (rootDirectory: string, pathInput: string): string => {
  const root = toRootedFilePath(portablePath(rootDirectory), undefined)
  const path = toRootedFilePath(portablePath(pathInput), undefined)
  const prefix = directoryPrefix(root)
  if (path.startsWith(prefix)) return path.slice(prefix.length)
  return relativeSegments(root, path)
}
const makeDiagnostic = (
  candidate: PureCandidate,
  node: AstNode,
  chain: Chain,
  rule: string,
  message: string,
  rootDirectory: string,
): CompilerDiagnostic => {
  const replacement = replacementFor(rule)
  const filePath = relativeSourcePath(rootDirectory, node.getSourceFile().fileName)
  const span = spanOf(node)
  return {
    filePath,
    start: span.start,
    message: `${candidate.name} [${rule}] at ${filePath}:${span.start}-${span.end}: ${message}. Chain: ${
      chain.join(' -> ')
    }. ${replacement}`,
    root: candidate.name,
    chain,
    span,
    rule,
    replacement,
  }
}
const isMutatingMember = (member: string | undefined): boolean => member !== undefined && mutatingMethods.has(member)
const isNonLocalMutatingAccess = (local: boolean, member: string | undefined): boolean =>
  [!local, isMutatingMember(member)].every(Boolean)
const isDynamicElementAccess = (node: Node, member: string | undefined): boolean =>
  [
    member === undefined,
    isElementAccessExpression(node) && node.argumentExpression.kind !== SyntaxKind.NumericLiteral,
  ].every(Boolean)
const isDynamicNamedCall = (local: boolean, text: string): boolean =>
  [!local, ['eval', 'Function'].includes(text)].every(Boolean)
const isReflectiveCall = (local: boolean, text: string): boolean =>
  [!local, text === 'Reflect.construct'].every(Boolean)
const isTokenNode = (node: Node): boolean =>
  [
    node.kind >= SyntaxKind.FirstToken,
    node.kind <= SyntaxKind.LastToken,
  ].every(Boolean)

const validateRoot = (
  project: Project,
  candidate: PureCandidate,
  rootDirectory: string,
): { readonly root: PureRoot; readonly diagnostics: ReadonlyArray<CompilerDiagnostic> } => {
  const symbols: Array<PureSymbol> = []
  const schemas: Array<PureSymbol> = []
  const diagnostics: Array<CompilerDiagnostic> = []
  const visited = new Set<string>()
  let recordReachable = true

  const reject = (node: AstNode, chain: Chain, rule: string, message: string): void => {
    if (diagnostics.length === 0) {
      diagnostics.push(makeDiagnostic(candidate, node, chain, rule, message, rootDirectory))
    }
  }
  const record = (name: string, node: AstNode, schema: boolean, reachable: boolean): void => {
    const sourceSpan = spanOf(node)
    const sourcePath = relativeSourcePath(rootDirectory, node.getSourceFile().fileName)
    const reference = { symbol: name, sourcePath, sourceSpan, schema }
    const sameReference = (symbol: PureSymbol): boolean =>
      [
        symbol.symbol === name,
        symbol.sourcePath === sourcePath,
        symbol.sourceSpan.start === sourceSpan.start,
      ].every(Boolean)
    const addUnique = (target: Array<PureSymbol>): void => {
      if (target.some(sameReference)) return
      target.push(reference)
    }
    const targets = [
      { allowed: schema, target: schemas },
      { allowed: [reachable, recordReachable].every(Boolean), target: symbols },
    ]
    targets.filter(({ allowed }) => allowed).forEach(({ target }) => addUnique(target))
  }

  const visitDeclaration = (name: string, declaration: DeclarationBase, chain: Chain): void => {
    const key = `${declaration.getSourceFile().fileName}:${declaration.pos}:${recordReachable}`
    const skip = [visited.has(key), diagnostics.length > 0, typeOnlyDeclarations.has(declaration.kind)].some(Boolean)
    if (skip) return
    visited.add(key)
    runDeclarationVisitor(name, declaration, chain)
  }
  const visitLocalDeclaration = (node: AstNode, name: string, declaration: Declaration, chain: Chain): void => {
    const resolved = declaration.resolve(project)
    if (resolved === undefined) {
      reject(node, chain, 'unresolved-symbol', `${name} has no resolvable declaration`)
      return
    }
    visitDeclaration(name, resolved, chain)
  }
  const externalDiagnosticRule = (name: string): string => ioGlobals.has(name) ? 'io' : 'unapproved-import'
  const visitExternalReference = (
    node: Node,
    chain: Chain,
    name: string,
    declarations: ReadonlyArray<Declaration>,
  ): void => {
    const approved = [declarations.some((declaration) => effectPath(declaration.path)), benignGlobals.has(name)].some(
      Boolean,
    )
    if (approved) return
    const rule = externalDiagnosticRule(name)
    reject(node, [...chain, name], rule, `${name} resolves outside the approved pure surface`)
  }
  const visitResolvedReference = (node: Node, chain: Chain, symbol: Symbol, name: string): void => {
    const local = symbol.declarations.filter((declaration) => localPath(declaration.path))
    if (local.length > 0) {
      local.forEach((declaration) => visitLocalDeclaration(node, name, declaration, [...chain, name]))
      return
    }
    visitExternalReference(node, chain, name, symbol.declarations)
  }
  const visitUnresolvedReference = (node: Node, chain: Chain, name: string): void => {
    if (benignGlobals.has(name)) return
    reject(node, [...chain, name], 'unresolved-symbol', `${name} has no canonical symbol`)
  }
  const nodeReferenceName = (node: Node): string => isIdentifier(node) ? node.text : node.getText(node.getSourceFile())
  const symbolReferenceName = (node: Node, symbol: Symbol | undefined): string =>
    symbol === undefined ? nodeReferenceName(node) : symbol.name
  const visitReference = (node: Node, chain: Chain): void => {
    const symbol = symbolAt(project, node)
    const name = symbolReferenceName(node, symbol)
    if (symbol === undefined) {
      visitUnresolvedReference(node, chain, name)
      return
    }
    visitResolvedReference(node, chain, symbol, name)
  }

  const visitParameter = (parameter: FunctionNode['parameters'][number], chain: Chain): void => {
    if (parameter.initializer !== undefined) visit(parameter.initializer, chain)
  }
  const visitBody = (body: Node | undefined, chain: Chain): void => {
    if (body !== undefined) visit(body, chain)
  }
  const isAsyncFunction = (node: FunctionNode): boolean =>
    node.modifiers?.some((modifier) => modifier.kind === SyntaxKind.AsyncKeyword) === true
  const visitFunction = (node: FunctionNode, chain: Chain): void => {
    if (isAsyncFunction(node)) {
      reject(node, chain, 'async', 'Async functions execute outside the pure decision')
      return
    }
    node.parameters.forEach((parameter) => visitParameter(parameter, chain))
    visitBody(node.body, chain)
  }
  const visitArguments = (node: NewExpression, chain: Chain): void => {
    node.arguments?.forEach((argument) => visit(argument, chain))
  }
  const isResolvedSchema = (declaration: DeclarationBase | undefined): declaration is ClassDeclaration =>
    declaration !== undefined && isSchemaClass(project, declaration)
  const expressionName = (node: Node): string => nodeReferenceName(node)
  const visitAllowed = (
    node: AstNode,
    chain: Chain,
    violation: { readonly rule: string } | undefined,
    message: string,
    allowed: () => void,
  ): void => {
    if (violation === undefined) {
      allowed()
      return
    }
    reject(node, chain, violation.rule, message)
  }
  const visitNew = (node: NewExpression, chain: Chain): void => {
    const expression = node.expression
    const declarations = localDeclarations(project, expression)
    const resolved = declarations.map((declaration) => declaration.resolve(project))
    const schema = resolved.find(isResolvedSchema)
    visitAllowed(
      node,
      chain,
      schema === undefined ? { rule: 'dynamic-construction' } : undefined,
      'Only a known local Schema.TaggedClass may be constructed',
      () => {
        if (schema === undefined) return
        record(expressionName(expression), schema, true, true)
        visitArguments(node, chain)
      },
    )
  }

  const visitChildren = (node: Node, chain: Chain): void => {
    node.forEachChild((child) => visit(child, chain))
  }
  const visitConstAssertion = (node: AsExpression, chain: Chain): void => {
    const checked = node.type.getText(node.getSourceFile()) === 'const'
    visitAllowed(
      node,
      chain,
      checked ? undefined : { rule: 'unchecked-assertion' },
      'Only as const is a checked assertion',
      () => visit(node.expression, chain),
    )
  }
  const visitAssertion = (node: Node, chain: Chain): void => {
    if (isAsExpression(node)) {
      visitConstAssertion(node, chain)
      return
    }
    reject(node, chain, 'unchecked-assertion', 'Only as const is a checked assertion')
  }
  const visitUpdate = (node: Node, chain: Chain): void => {
    reject(node, chain, 'mutation', 'Update and delete expressions mutate state')
  }
  const isAssignment = (node: Node): boolean =>
    isBinaryExpression(node) && assignmentOperators.has(node.operatorToken.kind)
  const visitBinary = (node: Node, chain: Chain): void => {
    visitAllowed(
      node,
      chain,
      isAssignment(node) ? { rule: 'mutation' } : undefined,
      'Assignment expressions mutate state',
      () => visitChildren(node, chain),
    )
  }
  const elementExpression = (node: Node): Node => isElementAccessExpression(node) ? node.expression : node
  const propertyExpression = (node: Node): Node => isPropertyAccessExpression(node) ? node.expression : node
  const callCallee = (node: Node): Node => isCallExpression(node) ? node.expression : node
  const ambientViolationRule = (ambient: string | undefined): string => ambient ?? 'ambient-access'
  const memberLabel = (member: string | undefined): string => member ?? 'Member'
  const visitElementAccess = (node: Node, chain: Chain): void => {
    const expression = elementExpression(node)
    const member = memberName(node)
    const ambient = ambientMemberRule(project, expression, member)
    const local = localDeclarations(project, node).length > 0
    const violations = [
      { rule: 'reflective-construction', applies: member === 'constructor' },
      { rule: ambientViolationRule(ambient), applies: ambient !== undefined },
      { rule: 'mutation', applies: isNonLocalMutatingAccess(local, member) },
      { rule: 'reflective-construction', applies: isDynamicElementAccess(node, member) },
    ]
    const violation = violations.find((entry) => entry.applies)
    visitAllowed(
      node,
      chain,
      violation,
      'Computed member access escapes the closed pure graph',
      () => visitChildren(node, chain),
    )
  }
  const isLocalPropertyAccess = (node: Node, local: boolean): node is PropertyAccessExpression =>
    local && isPropertyAccessExpression(node)
  const visitLocalPropertyAccess = (node: PropertyAccessExpression, chain: Chain): void => {
    visitReference(node, chain)
    visit(node.expression, chain)
  }
  const continuePropertyAccess = (node: Node, chain: Chain, local: boolean): void => {
    if (isLocalPropertyAccess(node, local)) {
      visitLocalPropertyAccess(node, chain)
      return
    }
    visitChildren(node, chain)
  }
  const visitPropertyAccess = (node: Node, chain: Chain): void => {
    const expression = propertyExpression(node)
    const member = memberName(node)
    const ambient = ambientMemberRule(project, expression, member)
    const local = localDeclarations(project, node).length > 0
    const violations = [
      { rule: 'reflective-construction', applies: member === 'constructor' },
      { rule: ambientViolationRule(ambient), applies: ambient !== undefined },
      { rule: 'mutation', applies: isNonLocalMutatingAccess(local, member) },
    ]
    const violation = violations.find((entry) => entry.applies)
    visitAllowed(
      node,
      [...chain, node.getText(node.getSourceFile())],
      violation,
      `${memberLabel(member)} escapes the closed pure graph`,
      () => continuePropertyAccess(node, chain, local),
    )
  }
  const visitCall = (node: Node, chain: Chain): void => {
    const callee = callCallee(node)
    const text = callee.getText(node.getSourceFile())
    const local = localDeclarations(project, callee).length > 0
    const member = memberName(callee)
    const violations = [
      { rule: 'dynamic-import', applies: callee.kind === SyntaxKind.ImportKeyword },
      { rule: 'dynamic-code', applies: isDynamicNamedCall(local, text) },
      { rule: 'reflective-construction', applies: isReflectiveCall(local, text) },
      { rule: 'mutation', applies: isNonLocalMutatingAccess(local, member) },
    ]
    const violation = violations.find((entry) => entry.applies)
    visitAllowed(
      node,
      [...chain, text],
      violation,
      `${text} escapes the closed pure graph`,
      () => visitChildren(node, chain),
    )
  }
  const visitIdentifier = (node: Node, chain: Chain): void => {
    if (isReferenceName(node)) visitReference(node, chain)
  }
  const visitPropertyDeclaration = (node: Node, chain: Chain): void => {
    if (isPropertyDeclaration(node)) visitBody(node.initializer, chain)
  }
  const visitConstructor = (node: Node, chain: Chain): void => {
    if (!isConstructorDeclaration(node)) return
    node.parameters.forEach((parameter) => visitParameter(parameter, chain))
    visitBody(node.body, chain)
  }
  const visitUnknown = (node: Node, chain: Chain): void => {
    if (isTokenNode(node)) return
    reject(node, chain, 'unsupported-syntax', `${SyntaxKind[node.kind]} is outside the closed pure-IR surface`)
  }
  const visitSuppression = (node: Node, chain: Chain): boolean => {
    const sourceFile = node.getSourceFile()
    const trivia = sourceFile.text.slice(node.pos, node.getStart(sourceFile))
    const suppression = /@ts-(?:expect-error|ignore|nocheck)/.exec(trivia)
    if (suppression === null) return false
    reject(node, chain, 'suppression', `Type suppression ${suppression[0]} hides a decision error`)
    return true
  }
  const dispatchExpression = (node: Node, chain: Chain): void => {
    const visitor = expressionVisitors.get(node.kind) ?? visitUnknown
    visitor(node, chain)
  }
  const visit = (node: Node, chain: Chain): void => {
    const skip = [diagnostics.length > 0, isTypeReferenceNode(node), visitSuppression(node, chain)].some(Boolean)
    if (skip) return
    dispatchExpression(node, chain)
  }

  const visitVariableDeclaration = (name: string, declaration: DeclarationBase, chain: Chain): void => {
    record(name, declaration, false, true)
    const initializer = declarationInitializer(declaration)
    if (initializer === undefined) {
      reject(declaration, chain, 'unresolved-symbol', `${name} has no runtime initializer`)
      return
    }
    visit(initializer, chain)
  }
  const visitFunctionDeclaration = (name: string, declaration: DeclarationBase, chain: Chain): void => {
    record(name, declaration, false, true)
    if (isFunctionNodeBase(declaration)) visitFunction(declaration, chain)
  }
  const isFunctionInitializer = (node: Node | undefined): node is FunctionNode =>
    node !== undefined && isFunctionNode(node)
  const visitPropertyAssignmentDeclaration = (name: string, declaration: DeclarationBase, chain: Chain): void => {
    const initializer = declarationInitializer(declaration)
    if (isFunctionInitializer(initializer)) record(name, declaration, false, true)
    visitBody(initializer, chain)
  }
  const visitClassDeclaration = (name: string, declaration: DeclarationBase, chain: Chain): void => {
    if (isSchemaClass(project, declaration)) {
      record(name, declaration, true, true)
      declaration.members.forEach((member) => visit(member, chain))
      return
    }
    reject(declaration, chain, 'dynamic-construction', `${name} is not a local Schema.TaggedClass`)
  }
  const runDeclarationVisitor = (name: string, declaration: DeclarationBase, chain: Chain): void => {
    const visitor = declarationVisitors.get(declaration.kind)
    if (visitor === undefined) {
      reject(declaration, chain, 'unresolved-symbol', `${name} has no supported pure declaration`)
      return
    }
    visitor(name, declaration, chain)
  }

  const declarationVisitors = new Map<number, (name: string, declaration: DeclarationBase, chain: Chain) => void>([
    [SyntaxKind.VariableDeclaration, visitVariableDeclaration],
    [SyntaxKind.FunctionDeclaration, visitFunctionDeclaration],
    [SyntaxKind.FunctionExpression, visitFunctionDeclaration],
    [SyntaxKind.ArrowFunction, visitFunctionDeclaration],
    [SyntaxKind.MethodDeclaration, visitFunctionDeclaration],
    [SyntaxKind.PropertyAssignment, visitPropertyAssignmentDeclaration],
    [SyntaxKind.ClassDeclaration, visitClassDeclaration],
  ])
  const isUpdatePrefix = (node: Node): node is PrefixUnaryExpression =>
    isPrefixUnaryExpression(node) && [SyntaxKind.PlusPlusToken, SyntaxKind.MinusMinusToken].includes(node.operator)
  const visitKnownFunction = (node: Node, chain: Chain): void => {
    if (isFunctionNode(node)) visitFunction(node, chain)
  }
  const expressionVisitors = new Map<number, (node: Node, chain: Chain) => void>([
    ...[...traversablePureNodes].map((kind): [number, (node: Node, chain: Chain) => void] => [kind, visitChildren]),
    [SyntaxKind.AsExpression, visitAssertion],
    [SyntaxKind.TypeAssertionExpression, visitAssertion],
    [SyntaxKind.NonNullExpression, visitAssertion],
    [SyntaxKind.AwaitExpression, (node, chain) => reject(node, chain, 'async', 'Await executes asynchronous work')],
    [SyntaxKind.DeleteExpression, visitUpdate],
    [SyntaxKind.PostfixUnaryExpression, visitUpdate],
    [
      SyntaxKind.PrefixUnaryExpression,
      (node, chain) => isUpdatePrefix(node) ? visitUpdate(node, chain) : visitChildren(node, chain),
    ],
    [SyntaxKind.BinaryExpression, visitBinary],
    [SyntaxKind.NewExpression, (node, chain) => {
      if (isNewExpression(node)) visitNew(node, chain)
    }],
    [SyntaxKind.ElementAccessExpression, visitElementAccess],
    [SyntaxKind.PropertyAccessExpression, visitPropertyAccess],
    [SyntaxKind.CallExpression, visitCall],
    [SyntaxKind.Identifier, visitIdentifier],
    [SyntaxKind.FunctionDeclaration, visitKnownFunction],
    [SyntaxKind.FunctionExpression, visitKnownFunction],
    [SyntaxKind.ArrowFunction, visitKnownFunction],
    [SyntaxKind.MethodDeclaration, visitKnownFunction],
    [
      SyntaxKind.SatisfiesExpression,
      (node, chain) => isSatisfiesExpression(node) ? visit(node.expression, chain) : undefined,
    ],
    [SyntaxKind.PropertyDeclaration, visitPropertyDeclaration],
    [SyntaxKind.Constructor, visitConstructor],
  ])

  const recordSchemaDeclaration = (name: string, declaration: DeclarationBase): void => {
    if (isSchemaClass(project, declaration)) record(name, declaration, true, false)
  }
  const resolveSchemaDeclaration = (name: string, declaration: Declaration): void => {
    const resolved = declaration.resolve(project)
    if (resolved !== undefined) recordSchemaDeclaration(name, resolved)
  }
  const collectSchemaIdentifier = (node: Node): void => {
    if (!isIdentifier(node)) return
    localDeclarations(project, node).forEach((declaration) => resolveSchemaDeclaration(node.text, declaration))
  }
  const collectSchemas = (node: Node): void => {
    collectSchemaIdentifier(node)
    node.forEachChild(collectSchemas)
  }
  const visitConfigurationProperty = (property: ObjectProperty): void => {
    const previous: boolean = recordReachable
    recordReachable = !schemaConfigurationNames.has(propertyName(property) ?? '')
    visit(property, [candidate.name])
    recordReachable = previous
  }
  const validateConfiguration = (): void => {
    const configuration = configurationObject(project, candidate.call)
    if (configuration === undefined) return
    collectSchemas(configuration)
    configuration.properties.forEach(visitConfigurationProperty)
  }
  const ensureDecide = (): void => {
    if (decideExpression(project, candidate.call) === undefined) {
      reject(candidate.call, [candidate.name], 'unresolved-symbol', 'The decide function cannot be resolved')
    }
  }

  record(candidate.name, candidate.call, false, true)
  validateConfiguration()
  ensureDecide()
  return { root: { symbols, schemas }, diagnostics }
}

const validatePureGraphImpl = (
  project: Project,
  candidates: ReadonlyArray<PureCandidate>,
  rootDirectory: string,
): PureValidation => {
  const diagnostics: Array<CompilerDiagnostic> = []
  const roots = new Map<string, PureRoot>()
  for (const candidate of candidates) {
    const result = validateRoot(project, candidate, rootDirectory)
    diagnostics.push(...result.diagnostics)
    roots.set(pureRootKey(candidate), result.root)
  }
  return { diagnostics, roots }
}

export const validatePureGraph: {
  (
    candidates: ReadonlyArray<PureCandidate>,
    rootDirectory: string,
  ): (project: Project) => PureValidation
  (
    project: Project,
    candidates: ReadonlyArray<PureCandidate>,
    rootDirectory: string,
  ): PureValidation
} = dual(3, validatePureGraphImpl)

const firstNonZero = (values: ReadonlyArray<number>): number => values.find((value) => value !== 0) ?? 0

export const schemaReferences = (root: PureRoot): ReadonlyArray<PureSymbol> =>
  root.schemas.slice().sort((left, right) =>
    firstNonZero([
      compareText(left.symbol, right.symbol),
      compareText(left.sourcePath, right.sourcePath),
      left.sourceSpan.start - right.sourceSpan.start,
    ])
  )
