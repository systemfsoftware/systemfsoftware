import { Effect, Match, Option, Result, Schema } from 'effect'
import { Digest } from 'effect/crypto'
import {
  type BindingElement,
  type CallExpression,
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
  type VariableDeclaration,
} from 'tsrs/ast'
import { toRootedFilePath } from 'tsrs/path'
import { API, type Diagnostic, type Project, type Symbol, SymbolFlags } from 'tsrs/sync'
import {
  type Compiled,
  type CompiledArtifact,
  type CompilerDiagnostic,
  type CompileResult,
  type CompilerInput,
  type DecisionMarker,
  MarkerSymbol,
  type SymbolReference,
  WorkflowId,
} from './Manifest.schema.js'
import { type PureRoot, pureRootKey, type PureSymbol, schemaReferences, validatePureGraph } from './PureIR.js'

export interface CompileProjectOptions {
  readonly tsconfigPath: string
}

type NonEmpty<A> = readonly [A, ...A[]]

interface Candidate {
  readonly call: CallExpression
  readonly sourceFile: SourceFile
  readonly name: string
  readonly sourcePath: string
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
  message: diagnostic.text,
})

const failure = (message: string): CompileResult => ({
  _tag: 'Failed',
  diagnostics: [{ filePath: undefined, start: undefined, message }],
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

const isCellTypesDeclaration = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) =>
    /(?:^|\/)(?:packages\/effect-cell-types|node_modules\/@systemfsoftware\/effect-cell-types)\//.test(
      portablePath(declaration.path),
    )
  )

const isWorkflowDeclaration = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) =>
    /\/(?:Workflow(?:\.d)?\.[cm]?ts|dist\/index\.d\.[cm]?ts)$/.test(portablePath(declaration.path))
  )

const isCellTypesWorkflowDeclaration = (symbol: Symbol): boolean =>
  isCellTypesDeclaration(symbol) && isWorkflowDeclaration(symbol)

const isMakeSymbol = (symbol: Symbol): boolean => symbol.name === 'make' && isCellTypesWorkflowDeclaration(symbol)

const isWorkflowModuleSymbol = (symbol: Symbol): boolean => isCellTypesWorkflowDeclaration(symbol)

const unwrapParentheses = (node: Node): Node =>
  isParenthesizedExpression(node) ? unwrapParentheses(node.expression) : node

const unwrap = (node: Node): Node => {
  const unwrapped = unwrapParentheses(node)
  return isSatisfiesExpression(unwrapped) ? unwrap(unwrapped.expression) : unwrapped
}

const isWorkflowReceiverNode = (project: Project, node: Node): boolean =>
  Option.fromNullishOr(project.checker.getSymbolAtLocation(unwrap(node))).pipe(
    Option.map((symbol) => isWorkflowModuleSymbol(resolveSymbol(project, symbol))),
    Option.getOrElse(() => false),
  )

const variableInitializer = (declaration: Node): Node | undefined =>
  isVariableDeclaration(declaration) ? declaration.initializer : undefined

const hasMakeBindingName = (declaration: BindingElement): boolean =>
  Option.fromNullishOr(declaration.name).pipe(
    Option.map((name) => isIdentifier(name) && name.text === 'make'),
    Option.getOrElse(() => false),
  )

const isMakeBinding = (declaration: Node): declaration is BindingElement =>
  isBindingElement(declaration) && hasMakeBindingName(declaration)

const asVariableDeclaration = (node: Node): VariableDeclaration | undefined =>
  isVariableDeclaration(node) ? node : undefined

const bindingReceiver = (declaration: Node): Node | undefined => {
  if (!isMakeBinding(declaration)) return undefined
  return Option.fromNullishOr(asVariableDeclaration(declaration.parent.parent)).pipe(
    Option.map((variable) => variable.initializer),
    Option.getOrUndefined,
  )
}

const isVariableAlias = (project: Project, declaration: Node): boolean =>
  Option.fromNullishOr(variableInitializer(declaration)).pipe(
    Option.map((expression) => isWorkflowCallee(project, expression)),
    Option.getOrElse(() => false),
  )

const isBindingAlias = (project: Project, declaration: Node): boolean =>
  Option.fromNullishOr(bindingReceiver(declaration)).pipe(
    Option.map((expression) => isWorkflowReceiverNode(project, expression)),
    Option.getOrElse(() => false),
  )

const isWorkflowAliasSymbol = (project: Project, symbol: Symbol): boolean =>
  symbol.declarations.some((handle) =>
    Option.fromNullishOr(handle.resolve(project)).pipe(
      Option.map((declaration) => isVariableAlias(project, declaration) || isBindingAlias(project, declaration)),
      Option.getOrElse(() => false),
    )
  )

const isMemberAccess = (node: Node): node is PropertyAccessExpression | ElementAccessExpression =>
  isPropertyAccessExpression(node) || isElementAccessExpression(node)

const memberReceiver = (node: Node): Node | undefined => isMemberAccess(node) ? node.expression : undefined

const isDirectWorkflowSymbol = (project: Project, symbol: Symbol, receiver: Node | undefined): boolean =>
  Option.fromNullishOr(receiver).pipe(
    Option.map((node) => isMakeSymbol(resolveSymbol(project, symbol)) && isWorkflowReceiverNode(project, node)),
    Option.getOrElse(() => isMakeSymbol(resolveSymbol(project, symbol))),
  )

const calleeSymbol = (project: Project, expression: Node): Option.Option<Symbol> =>
  Option.fromNullishOr(project.checker.getSymbolAtLocation(expression)).pipe(
    Option.orElse(() =>
      isElementAccessExpression(expression)
        ? Option.fromNullishOr(project.checker.getSymbolAtLocation(expression.argumentExpression))
        : Option.none()
    ),
  )

const isWorkflowCallee = (project: Project, expression: Node): boolean => {
  const unwrapped = unwrap(expression)
  return calleeSymbol(project, unwrapped).pipe(
    Option.map((symbol) =>
      isDirectWorkflowSymbol(project, symbol, memberReceiver(unwrapped)) || isWorkflowAliasSymbol(project, symbol)
    ),
    Option.getOrElse(() => false),
  )
}

const isWorkflowCall = (project: Project, node: Node): node is CallExpression =>
  isCallExpression(node) && isWorkflowCallee(project, node.expression)

const collectWorkflowCalls = (project: Project, sourceFile: SourceFile): ReadonlyArray<CallExpression> => {
  const calls: Array<CallExpression> = []
  const visit = (node: Node): void => {
    if (isWorkflowCall(project, node)) calls.push(node)
    node.forEachChild(visit)
  }
  visit(sourceFile)
  return calls
}

const isExpressionWrapper = (node: Node): boolean => isParenthesizedExpression(node) || isSatisfiesExpression(node)

const outsideWrappers = (node: Node): Node => {
  let current = node
  while (isExpressionWrapper(current.parent)) current = current.parent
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

const candidateOf = (call: CallExpression, sourceFile: SourceFile, root: string): Candidate => ({
  call,
  sourceFile,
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
    : collectWorkflowCalls(project, sourceFile).map((call) => candidateOf(call, sourceFile, root))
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
        message: `No JavaScript artifact was emitted for ${symbol.symbol}`,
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
): Result.Result<DecisionMarker, CompilerDiagnostic> => {
  const { call, sourceFile, name, sourcePath: candidatePath } = candidate
  const start = call.getStart(sourceFile)
  const emitted = artifacts.get(candidatePath)
  if (emitted === undefined) {
    return Result.fail({
      filePath: candidatePath,
      start,
      message: `No JavaScript artifact was emitted for ${candidatePath}`,
    })
  }
  return Result.flatMap(
    referencesOf(root.symbols, artifacts),
    (reachablePureSymbols) =>
      Result.map(referencesOf(schemaReferences(root), artifacts), (schemaReferences): DecisionMarker => ({
        role: 'decision',
        name,
        workflowId: WorkflowId.make(`${candidatePath}#${name}@${start}`),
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
): Result.Result<DecisionMarker, CompilerDiagnostic> => {
  const { call, sourceFile, name, sourcePath: candidatePath } = candidate
  const root = roots.get(pureRootKey(candidate))
  if (root === undefined) {
    return Result.fail({
      filePath: candidatePath,
      start: call.getStart(sourceFile),
      message: `No pure graph was recorded for ${name}`,
    })
  }
  return markerWithRoot(candidate, artifacts, root)
}

const artifactIndex = (artifacts: ReadonlyArray<CompiledArtifact>): ReadonlyMap<string, CompiledArtifact> =>
  new Map(artifacts.flatMap((artifact) =>
    Option.fromNullishOr(artifact.sourcePath).pipe(
      Option.map((path) => [[path, artifact] as const]),
      Option.getOrElse((): ReadonlyArray<readonly [string, CompiledArtifact]> => []),
    )
  ))

const compareMarkerPaths = (left: DecisionMarker, right: DecisionMarker): number =>
  compareText(left.name, right.name) || compareText(left.sourcePath, right.sourcePath)

const compareMarkers = (left: DecisionMarker, right: DecisionMarker): number =>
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
  const markers = Result.all(candidates.map((candidate) => markerOf(candidate, indexed, pureRoots)))
  return Effect.map(
    hashInputs(project, tsconfigPath, inputFiles, root),
    ({ inputs, inputHash }): CompileResult =>
      Result.match(markers, {
        onFailure: failed,
        onSuccess: (resolved) => ({
          _tag: 'Compiled',
          artifacts,
          manifest: {
            version: 'cell-compiler/v1',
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
    Effect.catch((error) => Effect.succeed(failure(`Unable to encode TypeScript configuration: ${error.message}`))),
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
  candidates.forEach((candidate) => visit(candidate.sourceFile.fileName))
  return [...seen].sort().map((path) => toRootedFilePath(path, project.currentDirectory))
}

const finishEmit = (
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
      emit.outputFiles,
      pureRoots,
      watchPaths,
    )

const emitCandidates = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
  pureRoots: ReadonlyMap<string, PureRoot>,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const closure = emitClosure(project, candidates, sourceFiles)
  if (candidates.length === 0) {
    return finishCompilation(project, tsconfigPath, sourceFiles, inputFiles, candidates, new Map(), pureRoots, closure)
  }
  return finishEmit(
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
        emitCandidates(project, tsconfigPath, sourceFiles, inputFiles, candidates, pureRoots),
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
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const root = projectRoot(tsconfigPath)
  const candidates = candidatesOf(project, sourceFiles.map((sourceFile) => sourceFile.fileName), root)
  const pure = validatePureGraph(project, candidates, root)
  return isNonEmpty(pure.diagnostics)
    ? Effect.succeed({ _tag: 'Failed', diagnostics: pure.diagnostics })
    : Effect.flatMap(
      Effect.match(
        hashInputs(project, tsconfigPath, inputFiles, root),
        {
          onFailure: (error) => Result.fail(failure(`Unable to fingerprint compiler inputs: ${error.message}`)),
          onSuccess: Result.succeed,
        },
      ),
      (hashed) =>
        Result.match(hashed, {
          onFailure: Effect.succeed,
          onSuccess: ({ inputHash }) =>
            emitCached(project, tsconfigPath, sourceFiles, inputFiles, candidates, pure.roots, inputHash),
        }),
    )
}

const checkSemantics = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const diagnostics = project.program.getSemanticDiagnostics(sourceFiles.map((sourceFile) => sourceFile.fileName))
  return isNonEmpty(diagnostics)
    ? Effect.succeed(diagnosticsFailure(diagnostics, projectRoot(tsconfigPath)))
    : discoverCandidates(project, tsconfigPath, sourceFiles, inputFiles)
}

const compileSources = (project: Project, tsconfigPath: string): Effect.Effect<CompileResult, never, Digest.Digest> => {
  const allNames = [...project.program.getSourceFileNames()].sort()
  const names = [...project.program.getRootFileNames()].filter(isProjectSource).sort()
  if (names.length === 0) return Effect.succeed(failure('The TypeScript project contains no source files'))
  const sourceFiles = names.map((file) => project.program.getSourceFile(file))
    .filter((sourceFile): sourceFile is SourceFile => sourceFile !== undefined)
  const inputFiles = allNames.map((file) => project.program.getSourceFile(file))
    .filter((sourceFile): sourceFile is SourceFile => sourceFile !== undefined)
  return checkSemantics(project, tsconfigPath, sourceFiles, inputFiles)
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
          ? failure('No configured TypeScript project was discovered')
          : yield* compileSources(project, tsconfigPath)
      }),
    (api) => Effect.sync(() => api.close()),
  ).pipe(Effect.provide(Digest.layerWebCrypto))
