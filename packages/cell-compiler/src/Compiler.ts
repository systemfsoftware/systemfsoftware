import { Effect, Match, Option, Result, Schema } from 'effect'
import { Digest } from 'effect/crypto'
import {
  type BindingElement,
  type CallExpression,
  type DeclarationBase,
  type ElementAccessExpression,
  isBindingElement,
  isCallExpression,
  isElementAccessExpression,
  isExportAssignment,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isStringLiteral,
  isVariableDeclaration,
  type Node,
  type PropertyAccessExpression,
  type RootedFilePath,
  type SourceFile,
  type Statement,
  type VariableDeclaration,
} from 'tsrs/ast'
import { updateSourceFile } from 'tsrs/ast/factory'
import { toRootedFilePath } from 'tsrs/path'
import { API, type Diagnostic, ModuleKind, type Project, type Symbol, SymbolFlags } from 'tsrs/sync'
import {
  type Compiled,
  type CompiledArtifact,
  type CompilerDiagnostic,
  type CompileResult,
  type CompilerInput,
  type Marker,
  MarkerId,
  MarkerSymbol,
  type SymbolReference,
} from './Manifest.schema.js'
import { type PureRoot, pureRootKey, type PureSymbol, schemaReferences, validatePureGraph } from './PureIR.js'

export interface CompileProjectOptions {
  readonly tsconfigPath: string
}

type NonEmpty<A> = readonly [A, ...A[]]

type CandidateRole = 'decision' | 'shell' | 'process'

interface Candidate {
  readonly call: CallExpression
  readonly sourceFile: SourceFile
  readonly name: string
  readonly sourcePath: string
  readonly role: CandidateRole
}

const encoder = new TextEncoder()
const compiledCache = new Map<string, {
  readonly inputHash: string
  readonly result: Compiled
}>()
const portablePath = (path: string): string => path.split('\\').join('/')
const projectRoot = (tsconfigPath: string): string => {
  const root = tsconfigPath.slice(0, tsconfigPath.lastIndexOf('/'))
  return root === '' ? '/' : root
}
const sharedPrefixLength = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): number => {
  const divergence = left.findIndex((segment, index) => segment !== right[index])
  return divergence === -1 ? Math.min(left.length, right.length) : divergence
}
const withTrailingSeparator = (path: string): string => path.endsWith('/') ? path : `${path}/`

const relativeTo = (rootInput: string, pathInput: string): string => {
  const root = toRootedFilePath(portablePath(rootInput), undefined)
  const path = toRootedFilePath(portablePath(pathInput), undefined)
  const rootWithSeparator = withTrailingSeparator(root)
  if (path.startsWith(rootWithSeparator)) return path.slice(rootWithSeparator.length)
  const rootSegments = root.split('/')
  const pathSegments = path.split('/')
  const shared = sharedPrefixLength(rootSegments, pathSegments)
  return [...rootSegments.slice(shared).map(() => '..'), ...pathSegments.slice(shared)].join('/')
}
const sourcePath = (root: string, path: string): string => relativeTo(root, path)
const isDeclarationFile = (path: string): boolean => /\.d\.(?:ts|cts|mts)$/.test(path)
const isSourceFile = (path: string): boolean => /\.(?:cts|mts|tsx?)$/.test(path) && !isDeclarationFile(path)
const isProjectSource = (path: string): boolean =>
  isSourceFile(path) && !/(?:^|\/)node_modules(?:\/|$)/.test(portablePath(path))
const isNonEmpty = <A>(values: ReadonlyArray<A>): values is NonEmpty<A> => values.length > 0
const compareText = (left: string, right: string): number => left < right ? -1 : Number(left > right)

const diagnosticOf = (diagnostic: Diagnostic, root: string): CompilerDiagnostic => ({
  filePath: diagnostic.fileName === undefined ? undefined : sourcePath(root, diagnostic.fileName),
  start: diagnostic.pos,
  message: `${diagnostic.text}. Fix the reported TypeScript error at this file and position, then rerun compilation.`,
  rule: 'typescript',
  replacement: 'Fix the reported TypeScript error at this file and position, then rerun compilation.',
})

const failure = (message: string, rule: string, replacement: string): CompileResult => ({
  _tag: 'Failed',
  diagnostics: [{ filePath: undefined, start: undefined, message: `${message}. ${replacement}`, rule, replacement }],
})

const failed = (diagnostic: CompilerDiagnostic): CompileResult => ({ _tag: 'Failed', diagnostics: [diagnostic] })

const diagnosticsFailure = (diagnostics: NonEmpty<Diagnostic>, root: string): CompileResult => ({
  _tag: 'Failed',
  diagnostics: [
    diagnosticOf(diagnostics[0], root),
    ...diagnostics.slice(1).map((diagnostic) => diagnosticOf(diagnostic, root)),
  ],
})

const resolveSymbol = (project: Project, symbol: Symbol): Symbol =>
  (symbol.flags & SymbolFlags.Alias) === 0 ? symbol : project.checker.getAliasedSymbol(symbol)

const cellTypesPackagePattern =
  /(?:^|\/)(?:packages\/effect-cell-types|node_modules\/@systemfsoftware\/effect-cell-types)\//
const rolePackagePatterns: Readonly<Record<CandidateRole, RegExp>> = {
  decision: cellTypesPackagePattern,
  shell: cellTypesPackagePattern,
  process: /(?:^|\/)(?:packages\/effect-process|node_modules\/@systemfsoftware\/effect-process)\//,
}

const roleSourcePatterns: Readonly<Record<CandidateRole, RegExp>> = {
  decision: /\/Workflow(?:\.d)?\.[cm]?ts$/,
  shell: /\/Sandwich(?:\.d)?\.[cm]?ts$/,
  process: /\/Process(?:\.d)?\.[cm]?ts$/,
}

const roleNames: Readonly<Record<CandidateRole, ReadonlyArray<string>>> = {
  decision: ['make'],
  shell: ['named', 'writer'],
  process: ['make'],
}

const isRolePackageDeclaration = (symbol: Symbol, role: CandidateRole): boolean =>
  symbol.declarations.some((declaration) => rolePackagePatterns[role].test(portablePath(declaration.path)))

const isSourceRoleDeclaration = (path: string, role: CandidateRole): boolean => roleSourcePatterns[role].test(path)

const isRoleDeclaration = (symbol: Symbol, role: CandidateRole): boolean =>
  symbol.declarations.some((declaration) => {
    const path = portablePath(declaration.path)
    return /\/(?:dist\/index\.d\.[cm]?ts)$/.test(path) || isSourceRoleDeclaration(path, role)
  })

const isCanonicalRoleDeclaration = (symbol: Symbol, role: CandidateRole): boolean =>
  isRolePackageDeclaration(symbol, role) && isRoleDeclaration(symbol, role)

const matchesRoleName = (name: string, role: CandidateRole): boolean =>
  roleNames[role].some((candidate) => candidate === name)

const isRoleSymbol = (symbol: Symbol, role: CandidateRole): boolean =>
  matchesRoleName(symbol.name, role) && isCanonicalRoleDeclaration(symbol, role)

const unwrapParentheses = (node: Node): Node =>
  isParenthesizedExpression(node) ? unwrapParentheses(node.expression) : node

const unwrap = (node: Node): Node => {
  const unwrapped = unwrapParentheses(node)
  return isSatisfiesExpression(unwrapped) ? unwrap(unwrapped.expression) : unwrapped
}

const isRoleReceiverNode = (project: Project, node: Node, role: CandidateRole): boolean =>
  Option.fromNullishOr(project.checker.getSymbolAtLocation(unwrap(node))).pipe(
    Option.map((symbol) => isCanonicalRoleDeclaration(resolveSymbol(project, symbol), role)),
    Option.getOrElse(() => false),
  )

const variableInitializer = (declaration: Node): Node | undefined =>
  isVariableDeclaration(declaration) ? declaration.initializer : undefined

const hasRoleBindingName = (declaration: BindingElement, role: CandidateRole): boolean =>
  Option.fromNullishOr(declaration.name).pipe(
    Option.map((name) => isIdentifier(name) && matchesRoleName(name.text, role)),
    Option.getOrElse(() => false),
  )

const isRoleBinding = (declaration: Node, role: CandidateRole): declaration is BindingElement =>
  isBindingElement(declaration) && hasRoleBindingName(declaration, role)

const asVariableDeclaration = (node: Node): VariableDeclaration | undefined =>
  isVariableDeclaration(node) ? node : undefined

const bindingReceiver = (declaration: Node, role: CandidateRole): Node | undefined => {
  if (!isRoleBinding(declaration, role)) return undefined
  return Option.fromNullishOr(asVariableDeclaration(declaration.parent.parent)).pipe(
    Option.map((variable) => variable.initializer),
    Option.getOrUndefined,
  )
}

const isVariableAlias = (project: Project, declaration: Node, role: CandidateRole): boolean =>
  Option.fromNullishOr(variableInitializer(declaration)).pipe(
    Option.map((expression) => isRoleCallee(project, expression, role)),
    Option.getOrElse(() => false),
  )

const isBindingAlias = (project: Project, declaration: Node, role: CandidateRole): boolean =>
  Option.fromNullishOr(bindingReceiver(declaration, role)).pipe(
    Option.map((expression) => isRoleReceiverNode(project, expression, role)),
    Option.getOrElse(() => false),
  )

const isRoleAliasSymbol = (project: Project, symbol: Symbol, role: CandidateRole): boolean =>
  symbol.declarations.some((handle) =>
    Option.fromNullishOr(handle.resolve(project)).pipe(
      Option.map((declaration) =>
        isVariableAlias(project, declaration, role) || isBindingAlias(project, declaration, role)
      ),
      Option.getOrElse(() => false),
    )
  )

const isMemberAccess = (node: Node): node is PropertyAccessExpression | ElementAccessExpression =>
  isPropertyAccessExpression(node) || isElementAccessExpression(node)

const memberReceiver = (node: Node): Node | undefined => isMemberAccess(node) ? node.expression : undefined

const isDirectRoleSymbol = (
  project: Project,
  symbol: Symbol,
  receiver: Node | undefined,
  role: CandidateRole,
): boolean =>
  Option.fromNullishOr(receiver).pipe(
    Option.map((node) => isRoleSymbol(resolveSymbol(project, symbol), role) && isRoleReceiverNode(project, node, role)),
    Option.getOrElse(() => isRoleSymbol(resolveSymbol(project, symbol), role)),
  )

const calleeSymbol = (project: Project, expression: Node): Option.Option<Symbol> =>
  Option.fromNullishOr(project.checker.getSymbolAtLocation(expression)).pipe(
    Option.orElse(() =>
      isElementAccessExpression(expression)
        ? Option.fromNullishOr(project.checker.getSymbolAtLocation(expression.argumentExpression))
        : Option.none()
    ),
  )

const isRoleCallee = (project: Project, expression: Node, role: CandidateRole): boolean => {
  const unwrapped = unwrap(expression)
  return calleeSymbol(project, unwrapped).pipe(
    Option.map((symbol) =>
      isDirectRoleSymbol(project, symbol, memberReceiver(unwrapped), role) || isRoleAliasSymbol(project, symbol, role)
    ),
    Option.getOrElse(() => false),
  )
}

const isRoleCall = (project: Project, node: Node, role: CandidateRole): node is CallExpression =>
  isCallExpression(node) && isRoleCallee(project, node.expression, role)

const collectRoleCalls = (
  project: Project,
  sourceFile: SourceFile,
  role: CandidateRole,
): ReadonlyArray<CallExpression> => {
  const calls: Array<CallExpression> = []
  const visit = (node: Node): void => {
    if (isRoleCall(project, node, role)) calls.push(node)
    node.forEachChild(visit)
  }
  visit(sourceFile)
  return calls
}

const isExpressionWrapper = (node: Node): boolean => isParenthesizedExpression(node) || isSatisfiesExpression(node)

const isWrapperOrCall = (node: Node): boolean => isExpressionWrapper(node) || isCallExpression(node)

const outsideWrappers = (node: Node): Node => {
  let current = node
  while (isWrapperOrCall(current.parent)) current = current.parent
  return current.parent
}

const declarationOf = (call: CallExpression): VariableDeclaration | undefined =>
  asVariableDeclaration(outsideWrappers(call))

const declarationName = (call: CallExpression): string | undefined =>
  Option.fromNullishOr(declarationOf(call)).pipe(
    Option.map((declaration) => declaration.name),
    Option.filter(isIdentifier),
    Option.map((name) => name.text),
    Option.getOrUndefined,
  )

const defaultExportName = (call: CallExpression): string | undefined =>
  isExportAssignment(outsideWrappers(call)) ? 'default' : undefined

const candidateOf = (call: CallExpression, sourceFile: SourceFile, root: string, role: CandidateRole): Candidate => ({
  call,
  sourceFile,
  role,
  name: Option.fromNullishOr(declarationName(call)).pipe(
    Option.orElse(() => Option.fromNullishOr(defaultExportName(call))),
    Option.getOrElse(() => 'anonymous'),
  ),
  sourcePath: relativeTo(root, sourceFile.fileName),
})

const candidatesInFile = (project: Project, file: string, root: string): ReadonlyArray<Candidate> => {
  const sourceFile = project.program.getSourceFile(file)
  return sourceFile === undefined
    ? []
    : (['decision', 'shell', 'process'] as const).flatMap((role) =>
      collectRoleCalls(project, sourceFile, role).map((call) => candidateOf(call, sourceFile, root, role))
    )
}

const candidatesOf = (project: Project, files: ReadonlyArray<string>, root: string): ReadonlyArray<Candidate> =>
  files.flatMap((file) => candidatesInFile(project, file, root))

const sha256 = (text: string): Effect.Effect<string, never, Digest.Digest> =>
  Effect.flatMap(Digest.Digest, (digest) => digest.digestHex(Digest.sha256, encoder.encode(text)))

const isAbsolutePath = (value: string): boolean => value.startsWith('/') || /^[A-Za-z]:\//.test(value)

const configValue = (root: string, value: string): string => {
  const portable = portablePath(value)
  return isAbsolutePath(portable) ? relativeTo(root, portable) : portable
}

const isObject = (value: Schema.Json): value is Record<string, Schema.Json> => Object(value) === value

const portableObject = (root: string, value: Schema.Json): Schema.Json => {
  if (!isObject(value)) return value
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => compareText(left, right))
      .map(([key, entry]) => [key, portableConfig(root, entry)]),
  )
}

const portableNonArray = (root: string, value: Schema.Json): Schema.Json =>
  typeof value === 'string' ? configValue(root, value) : portableObject(root, value)

const isJsonArray = (value: Schema.Json): value is ReadonlyArray<Schema.Json> => Array.isArray(value)

const portableConfig = (root: string, value: Schema.Json): Schema.Json =>
  isJsonArray(value) ? value.map((entry) => portableConfig(root, entry)) : portableNonArray(root, value)

const configFingerprint = (project: Project, root: string): Effect.Effect<string, Schema.SchemaError> =>
  Effect.flatMap(
    Schema.decodeUnknownEffect(Schema.Json)({
      raw: project.parsedCommandLine.raw,
      options: project.parsedCommandLine.options,
    }),
    (config) =>
      Effect.fromResult(Schema.encodeUnknownResult(Schema.fromJsonString(Schema.Json))(portableConfig(root, config))),
  )

const hashInputs = (
  project: Project,
  tsconfigPath: string,
  inputFiles: ReadonlyArray<SourceFile>,
  root: string,
): Effect.Effect<
  { readonly inputs: ReadonlyArray<CompilerInput>; readonly inputHash: string },
  Schema.SchemaError,
  Digest.Digest
> =>
  Effect.flatMap(
    configFingerprint(project, root),
    (fingerprint) =>
      Effect.flatMap(sha256(fingerprint), (configHash) =>
        Effect.flatMap(
          Effect.forEach(inputFiles, (sourceFile) =>
            Effect.map(sha256(sourceFile.text), (hash): CompilerInput => ({
              sourcePath: sourcePath(root, sourceFile.fileName),
              sha256: hash,
            })), { concurrency: 1 }),
          (fileInputs) => {
            const inputs: ReadonlyArray<CompilerInput> = [
              { sourcePath: sourcePath(root, tsconfigPath), sha256: configHash },
              ...fileInputs,
            ]
            return Effect.map(
              sha256(inputs.map((input) => `${input.sourcePath}:${input.sha256}`).join('\n')),
              (inputHash) => ({ inputs, inputHash }),
            )
          },
        )),
  )

const artifactsOf = (
  outputFiles: ReadonlyMap<string, { readonly text: string; readonly sourceFileName?: string | undefined }>,
  root: string,
): ReadonlyArray<CompiledArtifact> =>
  [...outputFiles.entries()].filter(([path]) => /\.(?:mjs|cjs|js)$/.test(path)).map(([path, output]) => ({
    path: sourcePath(root, path),
    sourcePath: output.sourceFileName === undefined ? undefined : sourcePath(root, output.sourceFileName),
    text: output.text,
  })).sort((left, right) => compareText(left.path, right.path))

const referencesOf = (
  symbols: ReadonlyArray<PureSymbol>,
  artifacts: ReadonlyMap<string, CompiledArtifact>,
): Result.Result<ReadonlyArray<SymbolReference>, CompilerDiagnostic> =>
  Result.all(symbols.map((symbol) => {
    const artifact = artifacts.get(symbol.sourcePath)
    return artifact === undefined
      ? Result.fail({
        filePath: symbol.sourcePath,
        start: symbol.sourceSpan.start,
        message:
          `No JavaScript artifact was emitted for ${symbol.symbol}. Include the referenced declaration in the configured TypeScript project and preserve it during emission.`,
        rule: 'emission-missing-symbol',
        replacement:
          'Include the referenced declaration in the configured TypeScript project and preserve it during emission.',
      })
      : Result.succeed({
        symbol: MarkerSymbol.make(symbol.symbol),
        sourcePath: symbol.sourcePath,
        sourceSpan: symbol.sourceSpan,
        emittedPath: artifact.path,
      })
  }))

const markerWithRoot = (
  candidate: Candidate,
  artifacts: ReadonlyMap<string, CompiledArtifact>,
  root: PureRoot,
): Result.Result<Marker, CompilerDiagnostic> => {
  const { call, sourceFile, name, sourcePath: candidatePath } = candidate
  const start = call.getStart(sourceFile)
  const emitted = artifacts.get(candidatePath)
  if (emitted === undefined) {
    return Result.fail({
      filePath: candidatePath,
      start,
      message:
        `No JavaScript artifact was emitted for ${candidatePath}. Include the workflow root in the configured TypeScript project and preserve its emitted declaration.`,
      rule: 'emission-missing-root',
      replacement:
        'Include the workflow root in the configured TypeScript project and preserve its emitted declaration.',
    })
  }
  return Result.flatMap(
    referencesOf(root.symbols, artifacts),
    (reachablePureSymbols) =>
      Result.map(referencesOf(schemaReferences(root), artifacts), (schemaReferences): Marker => ({
        role: 'decision',
        name,
        markerId: MarkerId.make(`${candidatePath}#${name}@${start}`),
        symbol: MarkerSymbol.make(name),
        sourcePath: candidatePath,
        sourceSpan: { start, end: call.getEnd() },
        emittedPath: emitted.path,
        schemaReferences,
        reachablePureSymbols,
      })),
  )
}

const markerOf = (
  candidate: Candidate,
  artifacts: ReadonlyMap<string, CompiledArtifact>,
  roots: ReadonlyMap<string, PureRoot>,
): Result.Result<Marker, CompilerDiagnostic> => {
  const { call, sourceFile, name, sourcePath: candidatePath } = candidate
  const root = roots.get(pureRootKey(candidate))
  if (root === undefined) {
    return Result.fail({
      filePath: candidatePath,
      start: call.getStart(sourceFile),
      message:
        `No pure graph was recorded for ${name}. Resolve this root's workflow validation failure before requesting emission.`,
      rule: 'missing-pure-graph',
      replacement: `Resolve the workflow validation failure for ${name} before requesting emission.`,
    })
  }
  return markerWithRoot(candidate, artifacts, root)
}

const externalMarkerOf = (candidate: Candidate): Marker => {
  const { call, sourceFile, name, sourcePath: candidatePath } = candidate
  const start = call.getStart(sourceFile)
  return {
    role: candidate.role === 'process' ? 'process' : 'shell',
    name,
    markerId: MarkerId.make(`${candidatePath}#${name}@${start}`),
    symbol: MarkerSymbol.make(name),
    sourcePath: candidatePath,
    sourceSpan: { start, end: call.getEnd() },
    schemaReferences: [],
    reachablePureSymbols: [],
  }
}

const artifactIndex = (artifacts: ReadonlyArray<CompiledArtifact>): ReadonlyMap<string, CompiledArtifact> =>
  new Map(artifacts.flatMap((artifact) =>
    Option.fromNullishOr(artifact.sourcePath).pipe(
      Option.map((path) => [[path, artifact] as const]),
      Option.getOrElse((): ReadonlyArray<readonly [string, CompiledArtifact]> => []),
    )
  ))

const compareMarkerPaths = (left: Marker, right: Marker): number =>
  compareText(left.name, right.name) || compareText(left.sourcePath, right.sourcePath)

const compareMarkers = (left: Marker, right: Marker): number =>
  compareMarkerPaths(left, right) || left.sourceSpan.start - right.sourceSpan.start

const finishCompilation = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
  outputFiles: ReadonlyMap<string, { readonly text: string; readonly sourceFileName?: string | undefined }>,
  pureRoots: ReadonlyMap<string, PureRoot>,
  watchPaths: ReadonlyArray<string>,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const root = projectRoot(tsconfigPath)
  const artifacts = artifactsOf(outputFiles, root)
  const indexed = artifactIndex(artifacts)
  const markers = Result.all(candidates.map((candidate) =>
    candidate.role === 'decision'
      ? markerOf(candidate, indexed, pureRoots)
      : Result.succeed(externalMarkerOf(candidate))
  ))
  return Effect.map(
    hashInputs(project, tsconfigPath, inputFiles, root),
    ({ inputs, inputHash }): CompileResult =>
      Result.match(markers, {
        onFailure: failed,
        onSuccess: (resolved) => ({
          _tag: 'Compiled',
          artifacts,
          manifest: {
            version: 'cell-compiler/v2',
            sourcePaths: sourceFiles.map((sourceFile) => sourcePath(root, sourceFile.fileName)),
            watchPaths: [
              ...new Set([
                sourcePath(root, tsconfigPath),
                ...watchPaths.map((path) => sourcePath(root, path)),
              ]),
            ].sort(compareText),
            emittedPaths: artifacts.map((artifact) => artifact.path),
            inputs,
            inputHash,
            markers: [...resolved].sort(compareMarkers),
          },
        }),
      }),
  ).pipe(
    Effect.catch((error) =>
      Effect.succeed(failure(
        `Unable to encode TypeScript configuration: ${error.message}`,
        'tsconfig-encoding',
        'Correct the TypeScript configuration encoding error and rerun compilation',
      ))
    ),
  )
}

const dependencyPaths = (project: Project, sourceFile: SourceFile): ReadonlyArray<string> => {
  const paths: Array<string> = []
  const visit = (node: Node): void => {
    if (isStringLiteral(node)) {
      Option.fromNullishOr(project.checker.getSymbolAtLocation(node)).pipe(
        Option.map((symbol) => resolveSymbol(project, symbol)),
        Option.map((symbol) => paths.push(...symbol.declarations.map((declaration) => declaration.path))),
      )
    }
    node.forEachChild(visit)
  }
  visit(sourceFile)
  return paths
}

const emitClosure = (
  project: Project,
  candidates: ReadonlyArray<Candidate>,
  sourceFiles: ReadonlyArray<SourceFile>,
): ReadonlyArray<RootedFilePath> => {
  const byPath = new Map<string, SourceFile>(
    sourceFiles.map((sourceFile) => [sourceFile.fileName, sourceFile] as const),
  )
  const seen = new Set<string>()
  const visit = (file: string): void => {
    if (seen.has(file)) return
    seen.add(file)
    Option.fromNullishOr(byPath.get(file)).pipe(
      Option.map((sourceFile) =>
        dependencyPaths(project, sourceFile).filter(isProjectSource).forEach((dependency) => visit(dependency))
      ),
    )
  }
  candidates.filter((candidate) => candidate.role === 'decision').forEach((candidate) =>
    visit(candidate.sourceFile.fileName)
  )
  return [...seen].sort().map((path) => toRootedFilePath(path, project.currentDirectory))
}

const pureOutputFiles = (
  api: API,
  project: Project,
  sourceFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
  pureRoots: ReadonlyMap<string, PureRoot>,
  root: string,
  outputFiles: ReadonlyMap<string, { readonly text: string; readonly sourceFileName?: string | undefined }>,
): ReadonlyMap<string, { readonly text: string; readonly sourceFileName?: string | undefined }> => {
  const files = new Map<string, SourceFile>(sourceFiles.map((sourceFile) => [sourceFile.fileName, sourceFile] as const))
  const decisionCalls = candidates.filter((candidate) => candidate.role === 'decision')
  const symbols = [...pureRoots.values()].flatMap((root) => [...root.symbols, ...root.schemas])
  const next = new Map<string, { readonly text: string; readonly sourceFileName?: string | undefined }>()
  const retained = new Map<SourceFile, Set<Statement>>()
  const queue: Array<Statement> = []
  const statementsFor = (sourceFile: SourceFile): Set<Statement> => {
    const existing = retained.get(sourceFile)
    if (existing !== undefined) return existing
    const created = new Set<Statement>()
    retained.set(sourceFile, created)
    return created
  }
  const include = (statement: Statement): void => {
    const statements = statementsFor(statement.getSourceFile())
    if (statements.has(statement)) return
    statements.add(statement)
    queue.push(statement)
  }
  const includeProjectStatement = (statement: Statement): void => {
    const sourceFile = files.get(statement.getSourceFile().fileName)
    if (sourceFile === undefined) return
    Option.fromNullishOr(
      sourceFile.statements.find((candidate) => candidate.pos === statement.pos && candidate.end === statement.end),
    ).pipe(Option.map(include))
  }
  const topLevelStatement = (declaration: DeclarationBase): Statement | undefined =>
    declaration.getSourceFile().statements.find((statement) =>
      statement.pos <= declaration.pos && declaration.end <= statement.end
    )
  const includeDeclaration = (declaration: DeclarationBase): void => {
    Option.fromNullishOr(topLevelStatement(declaration)).pipe(Option.map(includeProjectStatement))
  }
  const includeSymbol = (symbol: Symbol): void =>
    symbol.declarations.forEach((declaration) => {
      Option.fromNullishOr(declaration.resolve(project)).pipe(Option.map(includeDeclaration))
    })
  const visit = (node: Node): void => {
    if (isIdentifier(node)) {
      Option.fromNullishOr(project.checker.getSymbolAtLocation(node)).pipe(
        Option.map((symbol) => {
          includeSymbol(symbol)
          includeSymbol(resolveSymbol(project, symbol))
        }),
      )
    }
    node.forEachChild(visit)
  }
  sourceFiles.forEach((sourceFile) => {
    const spans = [
      ...decisionCalls.filter((candidate) => candidate.sourceFile === sourceFile).map((candidate) => ({
        start: candidate.call.getStart(sourceFile),
        end: candidate.call.getEnd(),
      })),
      ...symbols.filter((symbol) => symbol.sourcePath === sourcePath(root, sourceFile.fileName)).map((symbol) =>
        symbol.sourceSpan
      ),
    ]
    sourceFile.statements.filter((statement) =>
      spans.some((span) => statement.getStart(sourceFile) <= span.start && statement.getEnd() >= span.end)
    ).forEach(include)
  })
  for (const statement of queue) visit(statement)
  const transpileStatements = (
    sourceFile: SourceFile,
    statements: ReadonlyArray<Statement>,
  ): { readonly text: string; readonly sourceFileName?: string | undefined } | undefined => {
    if (statements.length === 0) return undefined
    const filtered = updateSourceFile(sourceFile, statements, sourceFile.endOfFileToken)
    const printed = api.printer.printFile(filtered)
    const transpiled = api.transpileModule(printed, {
      compilerOptions: {
        ...project.parsedCommandLine.options,
        module: ModuleKind.ESNext,
        declaration: false,
        declarationMap: false,
        emitDeclarationOnly: false,
        sourceMap: false,
      },
      fileName: sourceFile.fileName,
    })
    return { text: transpiled.outputText, sourceFileName: sourceFile.fileName }
  }
  const sourceForOutput = (output: { readonly sourceFileName?: string | undefined }): SourceFile | undefined =>
    output.sourceFileName === undefined ? undefined : files.get(output.sourceFileName)
  const isTranspilableSource = (sourceFile: SourceFile | undefined, path: string): sourceFile is SourceFile =>
    sourceFile !== undefined && /\.(?:mjs|cjs|js)$/.test(path)
  outputFiles.forEach((output, path) => {
    const sourceFile = sourceForOutput(output)
    if (!isTranspilableSource(sourceFile, path)) return
    const statements = sourceFile.statements.filter((statement) => retained.get(sourceFile)?.has(statement) === true)
    Option.fromNullishOr(transpileStatements(sourceFile, statements)).pipe(
      Option.map((transpiled) => next.set(path, { ...output, ...transpiled })),
    )
  })
  return next
}

const finishEmit = (
  api: API,
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
  emit: ReturnType<Project['program']['getJavaScriptEmit']>,
  pureRoots: ReadonlyMap<string, PureRoot>,
  watchPaths: ReadonlyArray<string>,
): Effect.Effect<CompileResult, never, Digest.Digest> =>
  isNonEmpty(emit.diagnostics)
    ? Effect.succeed(diagnosticsFailure(emit.diagnostics, projectRoot(tsconfigPath)))
    : finishCompilation(
      project,
      tsconfigPath,
      sourceFiles,
      inputFiles,
      candidates,
      pureOutputFiles(api, project, sourceFiles, candidates, pureRoots, projectRoot(tsconfigPath), emit.outputFiles),
      pureRoots,
      watchPaths,
    )

const emitCandidates = (
  api: API,
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
  pureRoots: ReadonlyMap<string, PureRoot>,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const decisions = candidates.filter((candidate) => candidate.role === 'decision')
  const closure = emitClosure(project, decisions, sourceFiles)
  if (decisions.length === 0) {
    return finishCompilation(project, tsconfigPath, sourceFiles, inputFiles, candidates, new Map(), pureRoots, closure)
  }
  return finishEmit(
    api,
    project,
    tsconfigPath,
    sourceFiles,
    inputFiles,
    candidates,
    project.program.getJavaScriptEmit(closure),
    pureRoots,
    closure,
  )
}

const emitCached = (
  api: API,
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
  pureRoots: ReadonlyMap<string, PureRoot>,
  inputHash: string,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const cached = Option.fromNullishOr(compiledCache.get(tsconfigPath)).pipe(
    Option.filter((entry) => entry.inputHash === inputHash),
    Option.map((entry) => entry.result),
  )
  return cached.pipe(
    Option.map(Effect.succeed),
    Option.getOrElse(() =>
      Effect.map(
        emitCandidates(api, project, tsconfigPath, sourceFiles, inputFiles, candidates, pureRoots),
        (result): CompileResult =>
          Match.value(result).pipe(
            Match.tag('Compiled', (compiled): CompileResult => {
              compiledCache.set(tsconfigPath, { inputHash, result: compiled })
              return compiled
            }),
            Match.tag('Failed', (failed): CompileResult => failed),
            Match.exhaustive,
          ),
      )
    ),
  )
}

const discoverCandidates = (
  api: API,
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const root = projectRoot(tsconfigPath)
  const candidates = candidatesOf(project, sourceFiles.map((sourceFile) => sourceFile.fileName), root)
  const pure = validatePureGraph(project, candidates.filter((candidate) => candidate.role === 'decision'), root)
  return isNonEmpty(pure.diagnostics)
    ? Effect.succeed({ _tag: 'Failed', diagnostics: pure.diagnostics })
    : Effect.flatMap(
      Effect.match(
        hashInputs(project, tsconfigPath, inputFiles, root),
        {
          onFailure: (error) =>
            Result.fail(failure(
              `Unable to fingerprint compiler inputs: ${error.message}`,
              'input-fingerprint',
              'Check that every compiler input file is readable and rerun compilation',
            )),
          onSuccess: Result.succeed,
        },
      ),
      (hashed) =>
        Result.match(hashed, {
          onFailure: Effect.succeed,
          onSuccess: ({ inputHash }) =>
            emitCached(api, project, tsconfigPath, sourceFiles, inputFiles, candidates, pure.roots, inputHash),
        }),
    )
}

const checkSemantics = (
  api: API,
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const diagnostics = project.program.getSemanticDiagnostics(sourceFiles.map((sourceFile) => sourceFile.fileName))
  return isNonEmpty(diagnostics)
    ? Effect.succeed(diagnosticsFailure(diagnostics, projectRoot(tsconfigPath)))
    : discoverCandidates(api, project, tsconfigPath, sourceFiles, inputFiles)
}

const compileSources = (
  api: API,
  project: Project,
  tsconfigPath: string,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const allNames = [...project.program.getSourceFileNames()].sort()
  const names = [...project.program.getRootFileNames()].filter(isProjectSource).sort()
  if (names.length === 0) {
    return Effect.succeed(failure(
      'The TypeScript project contains no source files',
      'empty-project',
      'Add at least one TypeScript source file to the configured project',
    ))
  }
  const sourceFiles = names.map((file) => project.program.getSourceFile(file))
    .filter((sourceFile): sourceFile is SourceFile => sourceFile !== undefined)
  const inputFiles = allNames.map((file) => project.program.getSourceFile(file))
    .filter((sourceFile): sourceFile is SourceFile => sourceFile !== undefined)
  return checkSemantics(api, project, tsconfigPath, sourceFiles, inputFiles)
}

export const compileProject = (options: CompileProjectOptions): Effect.Effect<CompileResult> =>
  Effect.acquireUseRelease(
    Effect.sync(() => new API()),
    (api) =>
      Effect.gen(function*() {
        const snapshot = api.createSnapshot({ openProjects: [options.tsconfigPath] })
        const tsconfigPath = portablePath(toRootedFilePath(options.tsconfigPath, api.getCurrentDirectory()))
        const project = snapshot.getConfiguredProject(tsconfigPath)
        return project === undefined
          ? failure(
            'No configured TypeScript project was discovered',
            'project-discovery',
            'Pass tsconfigPath or run from a directory containing a TypeScript project',
          )
          : yield* compileSources(api, project, tsconfigPath)
      }),
    (api) => Effect.sync(() => api.close()),
  ).pipe(Effect.provide(Digest.layerWebCrypto))
