import { dual } from 'effect/Function'
import {
  type ArrowFunction,
  type CallExpression,
  type ClassDeclaration,
  type FunctionDeclaration,
  type FunctionExpression,
  isArrowFunction,
  isAsExpression,
  isAwaitExpression,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isDeleteExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isNewExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isTypeAssertion,
  isVariableDeclaration,
  type MethodDeclaration,
  type NewExpression,
  type Node,
  type ObjectLiteralExpression,
  type SourceFile,
  SyntaxKind,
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

const portablePath = (path: string): string => path.split('\\').join('/')
const localPath = (path: string): boolean =>
  /\.(?:cts|mts|tsx?)$/.test(path) && !/(?:^|\/)node_modules(?:\/|$)/.test(portablePath(path)) &&
  !/\.d\.(?:cts|mts|ts)$/.test(path)
const effectPath = (path: string): boolean =>
  /(?:^|\/)(?:node_modules\/(?:effect|@effect\/|@systemfsoftware\/effect-cell-types\/)|packages\/effect-cell-types\/)/
    .test(
      portablePath(path),
    )
const schemaPath = (path: string): boolean => /\.schema\.[cm]?ts$/.test(portablePath(path))
const compareText = (left: string, right: string): number => left < right ? -1 : Number(left > right)

const resolveSymbol = (project: Project, symbol: Symbol): Symbol =>
  (symbol.flags & SymbolFlags.Alias) === 0 ? symbol : project.checker.getAliasedSymbol(symbol)

const symbolAt = (project: Project, node: Node): Symbol | undefined => {
  const symbol = isIdentifier(node) && isShorthandPropertyAssignment(node.parent)
    ? project.checker.getShorthandAssignmentValueSymbol(node.parent)
    : project.checker.getSymbolAtLocation(node)
  return symbol === undefined ? undefined : resolveSymbol(project, symbol)
}

const declarationsOf = (project: Project, node: Node): ReadonlyArray<Symbol> => {
  const symbol = symbolAt(project, node)
  return symbol === undefined ? [] : [symbol]
}

const localDeclarations = (project: Project, node: Node) =>
  declarationsOf(project, node).flatMap((symbol) =>
    symbol.declarations.filter((declaration) => localPath(declaration.path))
  )

const isSchemaClass = (node: Node): node is ClassDeclaration =>
  isClassDeclaration(node) && (
    schemaPath(node.getSourceFile().fileName) ||
    node.heritageClauses?.some((clause) => /TaggedClass|TaggedError/.test(clause.getText(node.getSourceFile()))) ===
      true
  )

const hasSchemaClassAncestor = (node: Node): boolean => {
  if (node.kind === SyntaxKind.SourceFile) return false
  return isClassDeclaration(node) ? isSchemaClass(node) : hasSchemaClassAncestor(node.parent)
}

const unwrap = (node: Node): Node => {
  if (isParenthesizedExpression(node)) return unwrap(node.expression)
  if (isSatisfiesExpression(node)) return unwrap(node.expression)
  return node
}

const declarationInitializer = (node: Node): Node | undefined => {
  if (isVariableDeclaration(node) || isPropertyAssignment(node)) return node.initializer
  return undefined
}

const resolveLocalExpression = (project: Project, expression: Node): Node => {
  const unwrapped = unwrap(expression)
  if (!isIdentifier(unwrapped)) return unwrapped
  const declaration = localDeclarations(project, unwrapped)[0]
  const resolved = declaration?.resolve(project)
  const initializer = resolved === undefined ? undefined : declarationInitializer(resolved)
  return initializer === undefined ? unwrapped : resolveLocalExpression(project, initializer)
}

const configurationObject = (project: Project, call: CallExpression): ObjectLiteralExpression | undefined => {
  const argument = call.arguments[0]
  if (argument === undefined) return undefined
  const resolved = resolveLocalExpression(project, argument)
  return isObjectLiteralExpression(resolved) ? resolved : undefined
}

const propertyName = (node: ObjectLiteralExpression['properties'][number]): string | undefined =>
  !isSpreadAssignment(node) && isIdentifier(node.name) ? node.name.text : undefined

const decideExpression = (project: Project, call: CallExpression): Node | undefined => {
  const configuration = configurationObject(project, call)
  if (configuration === undefined) return undefined
  for (const property of configuration.properties) {
    if (propertyName(property) !== 'decide') continue
    if (isPropertyAssignment(property)) return property.initializer
    if (isShorthandPropertyAssignment(property)) return property.name
    if (isMethodDeclaration(property)) return property
  }
  return undefined
}

const isFunctionNode = (node: Node): node is FunctionNode =>
  isArrowFunction(node) || isFunctionExpression(node) || isMethodDeclaration(node)

const isReferenceName = (node: Node): boolean => {
  const parent = node.parent
  if (isPropertyAccessExpression(parent) && parent.name === node) return false
  if ('name' in parent && parent.name === node && !isShorthandPropertyAssignment(parent)) return false
  return true
}

const replacementFor = (rule: string): string => {
  switch (rule) {
    case 'ambient-clock':
      return 'Move the clock into the Effect shell and pass its value into the decision.'
    case 'ambient-randomness':
      return 'Move randomness into the Effect shell and pass its value into the decision.'
    case 'io':
      return 'Perform I/O in the Effect shell and pass its result into the decision.'
    case 'unapproved-import':
      return 'Pass the external capability result into the decision; only Effect primitives stay opaque.'
    case 'dynamic-import':
      return 'Use a static approved import, or load the module in the Effect shell.'
    case 'dynamic-code':
      return 'Replace dynamic code with a closed pure function.'
    case 'reflective-construction':
      return 'Construct a known local schema class directly, without constructor traversal.'
    case 'dynamic-construction':
      return 'Construct only a known local Schema.TaggedClass in decision code.'
    case 'unchecked-assertion':
      return 'Decode at the boundary or use a checked Schema constructor; only as const is allowed.'
    case 'suppression':
      return 'Remove the suppression and make the decision typecheck without it.'
    case 'async':
      return 'Perform asynchronous work in the Effect shell and pass its result into the decision.'
    case 'mutation':
      return 'Return a new value instead of mutating shared or local containers.'
    default:
      return 'Bind the value to a pure local declaration or pass it into the decision.'
  }
}

const spanOf = (node: Node): SourceSpan => ({
  start: node.getStart(node.getSourceFile()),
  end: node.getEnd(),
})

const relativeSourcePath = (rootDirectory: string, pathInput: string): string => {
  const root = toRootedFilePath(portablePath(rootDirectory), undefined)
  const path = toRootedFilePath(portablePath(pathInput), undefined)
  const prefix = root.endsWith('/') ? root : `${root}/`
  if (path.startsWith(prefix)) return path.slice(prefix.length)
  const rootSegments = root.split('/')
  const pathSegments = path.split('/')
  const divergence = rootSegments.findIndex((segment, index) => segment !== pathSegments[index])
  const shared = divergence === -1 ? Math.min(rootSegments.length, pathSegments.length) : divergence
  return [...rootSegments.slice(shared).map(() => '..'), ...pathSegments.slice(shared)].join('/')
}

const makeDiagnostic = (
  candidate: PureCandidate,
  node: Node,
  chain: ReadonlyArray<string>,
  rule: string,
  message: string,
  rootDirectory: string,
): CompilerDiagnostic => {
  const replacement = replacementFor(rule)
  return {
    filePath: relativeSourcePath(rootDirectory, node.getSourceFile().fileName),
    start: spanOf(node).start,
    message: `${candidate.name}: ${message}. ${replacement}`,
    root: candidate.name,
    chain,
    span: spanOf(node),
    rule,
    replacement,
  }
}

const validateRoot = (
  project: Project,
  candidate: PureCandidate,
  rootDirectory: string,
): { readonly root: PureRoot; readonly diagnostics: ReadonlyArray<CompilerDiagnostic> } => {
  const symbols: Array<PureSymbol> = []
  const schemas: Array<PureSymbol> = []
  const diagnostics: Array<CompilerDiagnostic> = []
  const visited = new Set<string>()

  const reject = (node: Node, chain: ReadonlyArray<string>, rule: string, message: string): void => {
    if (diagnostics.length === 0) {
      diagnostics.push(makeDiagnostic(candidate, node, chain, rule, message, rootDirectory))
    }
  }

  const record = (name: string, node: Node, schema = false, reachable = true): void => {
    const sourceSpan = spanOf(node)
    const sourcePath = relativeSourcePath(rootDirectory, node.getSourceFile().fileName)
    const reference = { symbol: name, sourcePath, sourceSpan, schema }
    const addUnique = (target: Array<PureSymbol>): void => {
      if (
        !target.some((symbol) =>
          symbol.symbol === name && symbol.sourcePath === sourcePath && symbol.sourceSpan.start === sourceSpan.start
        )
      ) target.push(reference)
    }
    if (schema) addUnique(schemas)
    if (reachable) addUnique(symbols)
  }

  const visitDeclaration = (name: string, declaration: Node, chain: ReadonlyArray<string>): void => {
    const key = `${declaration.getSourceFile().fileName}:${declaration.pos}`
    if (visited.has(key) || diagnostics.length > 0) return
    visited.add(key)
    if (
      [SyntaxKind.Parameter, SyntaxKind.PropertyDeclaration, SyntaxKind.PropertySignature].includes(declaration.kind)
    ) {
      return
    }
    if (hasSchemaClassAncestor(declaration.parent)) return
    if (isSchemaClass(declaration)) {
      record(name, declaration, true)
      return
    }
    if (isVariableDeclaration(declaration)) {
      record(name, declaration)
      if (declaration.initializer === undefined) {
        reject(declaration, chain, 'unresolved-symbol', `${name} has no runtime initializer`)
      } else {
        visit(declaration.initializer, chain)
      }
      return
    }
    if (isFunctionDeclaration(declaration) || isFunctionNode(declaration)) {
      record(name, declaration)
      visitFunction(declaration, chain)
      return
    }
    if (isPropertyAssignment(declaration)) {
      record(name, declaration)
      return
    }
    if (isClassDeclaration(declaration)) {
      reject(declaration, chain, 'dynamic-construction', `${name} is not a local Schema.TaggedClass`)
      return
    }
    const initializer = declarationInitializer(declaration)
    if (initializer !== undefined) {
      record(name, declaration)
      visit(initializer, chain)
      return
    }
    reject(declaration, chain, 'unresolved-symbol', `${name} has no supported pure declaration`)
  }

  const visitReference = (node: Node, chain: ReadonlyArray<string>): void => {
    const symbol = symbolAt(project, node)
    const name = symbol?.name ?? (isIdentifier(node) ? node.text : node.getText(node.getSourceFile()))
    if (symbol === undefined) {
      if (benignGlobals.has(name)) return
      reject(node, [...chain, name], 'unresolved-symbol', `${name} has no canonical symbol`)
      return
    }
    const declarations = symbol.declarations
    const local = declarations.filter((declaration) => localPath(declaration.path))
    if (local.length > 0) {
      for (const declaration of local) {
        const resolved = declaration.resolve(project)
        if (resolved === undefined) {
          reject(node, [...chain, name], 'unresolved-symbol', `${name} has no resolvable declaration`)
        } else {
          visitDeclaration(name, resolved, [...chain, name])
        }
      }
      return
    }
    if (declarations.some((declaration) => effectPath(declaration.path))) return
    if (benignGlobals.has(name)) return
    if (ioGlobals.has(name)) {
      reject(node, [...chain, name], 'io', `${name} performs I/O`)
      return
    }
    reject(node, [...chain, name], 'unapproved-import', `${name} resolves outside the approved pure surface`)
  }

  const visitFunction = (node: FunctionNode, chain: ReadonlyArray<string>): void => {
    if (node.modifiers?.some((modifier) => modifier.kind === SyntaxKind.AsyncKeyword) === true) {
      reject(node, chain, 'async', 'Async functions execute outside the pure decision')
      return
    }
    const sourceText = node.getSourceFile().text.slice(node.pos, node.end)
    const suppression = /@ts-(?:expect-error|ignore|nocheck)/.exec(sourceText)
    if (suppression !== null) {
      reject(node, chain, 'suppression', `Type suppression ${suppression[0]} hides a decision error`)
      return
    }
    for (const parameter of node.parameters) {
      if (parameter.initializer !== undefined) visit(parameter.initializer, chain)
    }
    if (node.body !== undefined) visit(node.body, chain)
  }

  const visitNew = (node: NewExpression, chain: ReadonlyArray<string>): void => {
    const expression = node.expression
    const declarations = localDeclarations(project, expression)
    const resolved = declarations.map((declaration) => declaration.resolve(project))
    const schema = resolved.find((declaration) => declaration !== undefined && isSchemaClass(declaration))
    if (schema !== undefined) {
      const name = isIdentifier(expression) ? expression.text : expression.getText(expression.getSourceFile())
      record(name, schema, true)
      node.arguments?.forEach((argument) => visit(argument, chain))
      return
    }
    reject(node, chain, 'dynamic-construction', 'Only a known local Schema.TaggedClass may be constructed')
  }

  const visit = (node: Node, chain: ReadonlyArray<string>): void => {
    if (diagnostics.length > 0) return
    if (isAsExpression(node)) {
      if (node.type.getText(node.getSourceFile()) !== 'const') {
        reject(node, chain, 'unchecked-assertion', 'Only as const is a checked assertion')
        return
      }
      visit(node.expression, chain)
      return
    }
    if (isTypeAssertion(node)) {
      reject(node, chain, 'unchecked-assertion', 'Angle-bracket assertions are unchecked')
      return
    }
    if (isAwaitExpression(node)) {
      reject(node, chain, 'async', 'Await executes asynchronous work')
      return
    }
    if (
      isDeleteExpression(node) || isPostfixUnaryExpression(node) ||
      (isPrefixUnaryExpression(node) &&
        [SyntaxKind.PlusPlusToken, SyntaxKind.MinusMinusToken].includes(node.operator))
    ) {
      reject(node, chain, 'mutation', 'Update and delete expressions mutate state')
      return
    }
    if (isBinaryExpression(node) && assignmentOperators.has(node.operatorToken.kind)) {
      reject(node, chain, 'mutation', 'Assignment expressions mutate state')
      return
    }
    if (isNewExpression(node)) {
      visitNew(node, chain)
      return
    }
    if (isPropertyAccessExpression(node)) {
      if (node.name.text === 'constructor') {
        reject(node, chain, 'reflective-construction', 'Constructor traversal escapes the closed pure graph')
        return
      }
      const text = node.getText(node.getSourceFile())
      const local = localDeclarations(project, node).length > 0
      if (!local && (text === 'Math.random' || text === 'Date.now')) {
        const rule = text === 'Math.random' ? 'ambient-randomness' : 'ambient-clock'
        reject(node, [...chain, text], rule, `${text} reads ambient process state`)
        return
      }
      if (local) {
        visitReference(node, chain)
        visit(node.expression, chain)
        return
      }
    }
    if (isCallExpression(node)) {
      const callee = node.expression
      const text = callee.getText(node.getSourceFile())
      const local = localDeclarations(project, callee).length > 0
      if (callee.kind === SyntaxKind.ImportKeyword) {
        reject(node, [...chain, 'import()'], 'dynamic-import', 'Dynamic imports perform runtime module loading')
        return
      }
      if (!local && ['eval', 'Function'].includes(text)) {
        reject(node, [...chain, text], 'dynamic-code', `${text} executes dynamic code`)
        return
      }
      if (!local && text === 'Reflect.construct') {
        reject(
          node,
          [...chain, text],
          'reflective-construction',
          'Reflect.construct bypasses direct schema construction',
        )
        return
      }
      if (!local && text === 'Date.now') {
        reject(node, [...chain, text], 'ambient-clock', 'Date.now reads the ambient clock')
        return
      }
      if (!local && text === 'Math.random') {
        reject(node, [...chain, text], 'ambient-randomness', 'Math.random reads ambient randomness')
        return
      }
      if (!local && isPropertyAccessExpression(callee) && mutatingMethods.has(callee.name.text)) {
        reject(node, [...chain, text], 'mutation', `${callee.name.text} mutates its receiver`)
        return
      }
    }
    if (isIdentifier(node)) {
      if (isReferenceName(node)) visitReference(node, chain)
      return
    }
    if (isFunctionNode(node)) {
      visitFunction(node, chain)
      return
    }
    if (isSatisfiesExpression(node)) {
      visit(node.expression, chain)
      return
    }
    node.forEachChild((child) => visit(child, chain))
  }

  record(candidate.name, candidate.call)
  const configuration = configurationObject(project, candidate.call)
  const collectSchemas = (node: Node): void => {
    if (isIdentifier(node)) {
      for (const declaration of localDeclarations(project, node)) {
        const resolved = declaration.resolve(project)
        if (resolved !== undefined && isSchemaClass(resolved)) record(node.text, resolved, true, false)
      }
    }
    node.forEachChild(collectSchemas)
  }
  if (configuration !== undefined) collectSchemas(configuration)
  const decide = decideExpression(project, candidate.call)
  if (decide === undefined) {
    reject(candidate.call, [candidate.name], 'unresolved-symbol', 'The decide function cannot be resolved')
  } else {
    visit(decide, [candidate.name])
  }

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

export const schemaReferences = (root: PureRoot): ReadonlyArray<PureSymbol> =>
  root.schemas.slice().sort((left, right) =>
    compareText(left.symbol, right.symbol) || compareText(left.sourcePath, right.sourcePath) ||
    left.sourceSpan.start - right.sourceSpan.start
  )
