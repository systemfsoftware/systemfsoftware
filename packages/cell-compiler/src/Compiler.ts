import { Effect, Option, Schema } from 'effect'
import { Digest } from 'effect/crypto'
import {
  type CallExpression,
  isCallExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
  type Node,
  type PropertyAccessExpression,
  type SourceFile,
  type VariableDeclaration,
} from 'tsrs/ast'
import { API, type Diagnostic, type Project, type Symbol, SymbolFlags } from 'tsrs/sync'
import {
  type CompilerInput,
  type CompilerManifest,
  type DecisionMarker,
  MarkerSymbol,
  WorkflowId,
} from './Manifest.schema.js'

export interface CompileProjectOptions {
  readonly tsconfigPath: string
}

export interface CompilerDiagnostic {
  readonly filePath: string | undefined
  readonly start: number | undefined
  readonly message: string
}

export interface CompiledArtifact {
  readonly path: string
  readonly sourcePath: string | undefined
  readonly text: string
}

export interface CompileResult {
  readonly diagnostics: ReadonlyArray<CompilerDiagnostic>
  readonly artifacts: ReadonlyArray<CompiledArtifact>
  readonly manifest: CompilerManifest | undefined
}

interface Candidate {
  readonly call: CallExpression
  readonly sourceFile: SourceFile
  readonly name: string
  readonly sourcePath: string
}

const encoder = new TextEncoder()
const portablePath = (path: string): string => path.split('\\').join('/')
const projectRoot = (tsconfigPath: string): string => tsconfigPath.slice(0, tsconfigPath.lastIndexOf('/'))
const sharedPrefixLength = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): number => {
  const divergence = left.findIndex((segment, index) => segment !== right[index])
  return divergence === -1 ? Math.min(left.length, right.length) : divergence
}
const relativeTo = (rootInput: string, pathInput: string): string => {
  const root = portablePath(rootInput)
  const path = portablePath(pathInput)
  if (path.startsWith(`${root}/`)) return path.slice(root.length + 1)
  const rootSegments = root.split('/')
  const pathSegments = path.split('/')
  const shared = sharedPrefixLength(rootSegments, pathSegments)
  return [...rootSegments.slice(shared).map(() => '..'), ...pathSegments.slice(shared)].join('/')
}
const sourcePath = (root: string, path: string): string => relativeTo(root, path)
const isSourceFile = (path: string): boolean => /\.(?:cts|mts|tsx?)$/.test(path) && !path.endsWith('.d.ts')
const isProjectSource = (root: string, path: string): boolean =>
  [isSourceFile(path), path.startsWith(`${root}/`), !path.includes('node_modules')].every(Boolean)

const diagnosticOf = (diagnostic: Diagnostic, root: string): CompilerDiagnostic => ({
  filePath: diagnostic.fileName === undefined ? undefined : sourcePath(root, diagnostic.fileName),
  start: diagnostic.pos,
  message: diagnostic.text,
})

const failure = (message: string): CompileResult => ({
  diagnostics: [{ filePath: undefined, start: undefined, message }],
  artifacts: [],
  manifest: undefined,
})

const diagnosticsFailure = (diagnostics: ReadonlyArray<Diagnostic>, root: string): CompileResult => ({
  diagnostics: diagnostics.map((diagnostic) => diagnosticOf(diagnostic, root)),
  artifacts: [],
  manifest: undefined,
})

const resolveSymbol = (project: Project, symbol: Symbol): Symbol =>
  (symbol.flags & SymbolFlags.Alias) === 0 ? symbol : project.checker.getAliasedSymbol(symbol)

const isCellTypesDeclaration = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) => portablePath(declaration.path).includes('/effect-cell-types/'))

const isMakeSymbol = (symbol: Symbol): boolean => symbol.name === 'make' && isCellTypesDeclaration(symbol)

const declaresWorkflowModule = (symbol: Symbol): boolean =>
  symbol.declarations.some((declaration) => portablePath(declaration.path).endsWith('/Workflow.ts'))

const isWorkflowReceiver = (receiver: Symbol, resolved: Symbol): boolean =>
  [receiver.name === 'Workflow', resolved.name === 'Workflow_d_exports', declaresWorkflowModule(resolved)].some(
    Boolean,
  ) &&
  isCellTypesDeclaration(resolved)

const asCall = (node: Node): CallExpression | undefined => isCallExpression(node) ? node : undefined
const asProperty = (node: Node): PropertyAccessExpression | undefined =>
  isPropertyAccessExpression(node) ? node : undefined
const asMakeProperty = (property: PropertyAccessExpression): PropertyAccessExpression | undefined =>
  property.name.text === 'make' ? property : undefined

const areWorkflowSymbols = (project: Project, make: Symbol | undefined, receiver: Symbol | undefined): boolean =>
  Option.all([Option.fromNullishOr(make), Option.fromNullishOr(receiver)]).pipe(
    Option.map(([makeSymbol, receiverSymbol]) =>
      [
        isMakeSymbol(resolveSymbol(project, makeSymbol)),
        isWorkflowReceiver(receiverSymbol, resolveSymbol(project, receiverSymbol)),
      ].every(Boolean)
    ),
    Option.getOrElse(() => false),
  )

const workflowSymbols = (
  project: Project,
  call: CallExpression,
  property: PropertyAccessExpression,
): CallExpression | undefined =>
  areWorkflowSymbols(
      project,
      project.checker.getSymbolAtLocation(property),
      project.checker.getSymbolAtLocation(property.expression),
    )
    ? call
    : undefined

const workflowMake = (
  project: Project,
  call: CallExpression,
  property: PropertyAccessExpression,
): CallExpression | undefined => {
  const make = asMakeProperty(property)
  return make === undefined ? undefined : workflowSymbols(project, call, make)
}

const workflowProperty = (
  project: Project,
  call: CallExpression,
): CallExpression | undefined => {
  const property = asProperty(call.expression)
  return property === undefined ? undefined : workflowMake(project, call, property)
}

const workflowCall = (project: Project, node: Node): CallExpression | undefined => {
  const call = asCall(node)
  return call === undefined ? undefined : workflowProperty(project, call)
}

const collectWorkflowCalls = (project: Project, sourceFile: SourceFile): ReadonlyArray<CallExpression> => {
  const calls: Array<CallExpression> = []
  const visit = (node: Node): void => {
    const call = workflowCall(project, node)
    if (call !== undefined) calls.push(call)
    node.forEachChild(visit)
  }
  visit(sourceFile)
  return calls
}

const directDeclaration = (call: CallExpression, declaration: VariableDeclaration): VariableDeclaration | undefined =>
  declaration.initializer === call ? declaration : undefined

const declarationOf = (call: CallExpression): VariableDeclaration | undefined =>
  isVariableDeclaration(call.parent) ? directDeclaration(call, call.parent) : undefined

const declarationName = (call: CallExpression, sourceFile: SourceFile): string | undefined => {
  const declaration = declarationOf(call)
  return declaration === undefined ? undefined : declaration.name.getText(sourceFile)
}

interface CandidateCollection {
  readonly candidates: ReadonlyArray<Candidate>
  readonly diagnostics: ReadonlyArray<CompilerDiagnostic>
}

const emptyCandidates: CandidateCollection = { candidates: [], diagnostics: [] }

const candidateOf = (call: CallExpression, sourceFile: SourceFile, root: string): CandidateCollection => {
  const name = declarationName(call, sourceFile)
  const sourcePath = relativeTo(root, sourceFile.fileName)
  return name === undefined
    ? {
      candidates: [],
      diagnostics: [{
        filePath: sourcePath,
        start: call.getStart(sourceFile),
        message: 'Workflow.make decision root must be a named variable declaration',
      }],
    }
    : { candidates: [{ call, sourceFile, name, sourcePath }], diagnostics: [] }
}

const combineCandidates = (collections: ReadonlyArray<CandidateCollection>): CandidateCollection => ({
  candidates: collections.flatMap((collection) => collection.candidates),
  diagnostics: collections.flatMap((collection) => collection.diagnostics),
})

const candidatesInFile = (project: Project, file: string, root: string): CandidateCollection => {
  const sourceFile = project.program.getSourceFile(file)
  return sourceFile === undefined
    ? emptyCandidates
    : combineCandidates(collectWorkflowCalls(project, sourceFile).map((call) => candidateOf(call, sourceFile, root)))
}

const candidatesOf = (project: Project, files: ReadonlyArray<string>, root: string): CandidateCollection =>
  combineCandidates(files.map((file) => candidatesInFile(project, file, root)))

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
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, portableConfig(root, entry)]))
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
  [...outputFiles.entries()].map(([path, output]) => ({
    path: sourcePath(root, path),
    sourcePath: output.sourceFileName === undefined ? undefined : sourcePath(root, output.sourceFileName),
    text: output.text,
  })).sort((left, right) => left.path.localeCompare(right.path))

const markerOf = (candidate: Candidate, artifacts: ReadonlyArray<CompiledArtifact>): DecisionMarker => {
  const { call, sourceFile, name, sourcePath: candidatePath } = candidate
  const emitted = artifacts.find((artifact) => artifact.sourcePath === candidatePath)
  if (emitted === undefined) throw new Error(`No JavaScript artifact was emitted for ${candidatePath}`)
  return {
    role: 'decision',
    name,
    workflowId: WorkflowId.make(`${candidatePath}#${name}`),
    symbol: MarkerSymbol.make(name),
    sourcePath: candidatePath,
    sourceSpan: { start: call.getStart(sourceFile), end: call.getEnd() },
    emittedPath: emitted.path,
  }
}

const duplicateIdentityDiagnostics = (candidates: ReadonlyArray<Candidate>): ReadonlyArray<CompilerDiagnostic> => {
  const firstById = new Map<string, Candidate>()
  return candidates.flatMap((candidate) => {
    const id = `${candidate.sourcePath}#${candidate.name}`
    const first = firstById.get(id)
    if (first === undefined) {
      firstById.set(id, candidate)
      return []
    }
    return [{
      filePath: candidate.sourcePath,
      start: candidate.call.getStart(candidate.sourceFile),
      message: `Duplicate workflow identity ${id}`,
    }]
  })
}

const finishCompilation = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
  outputFiles: ReadonlyMap<string, { readonly text: string; readonly sourceFileName?: string | undefined }>,
): Effect.Effect<CompileResult, Schema.SchemaError, Digest.Digest> => {
  const root = projectRoot(tsconfigPath)
  const artifacts = artifactsOf(outputFiles, root)
  const markers = candidates.map((candidate) => markerOf(candidate, artifacts))
    .sort((left, right) => left.name.localeCompare(right.name) || left.sourcePath.localeCompare(right.sourcePath))
  return Effect.map(hashInputs(project, tsconfigPath, inputFiles, root), ({ inputs, inputHash }) => ({
    diagnostics: [],
    artifacts,
    manifest: {
      version: 'cell-compiler/v1',
      sourcePaths: sourceFiles.map((sourceFile) => sourcePath(root, sourceFile.fileName)),
      emittedPaths: artifacts.map((artifact) => artifact.path),
      inputs,
      inputHash,
      markers,
    },
  }))
}

const emitCandidates = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
): Effect.Effect<CompileResult, Schema.SchemaError, Digest.Digest> => {
  const root = projectRoot(tsconfigPath)
  const emit = project.program.getJavaScriptEmit([
    ...new Set(candidates.map((candidate) => candidate.sourceFile.fileName)),
  ])
  return emit.diagnostics.length > 0
    ? Effect.succeed(diagnosticsFailure(emit.diagnostics, root))
    : finishCompilation(project, tsconfigPath, sourceFiles, inputFiles, candidates, emit.outputFiles)
}

const discoverCandidates = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
): Effect.Effect<CompileResult, Schema.SchemaError, Digest.Digest> => {
  const root = projectRoot(tsconfigPath)
  const discovered = candidatesOf(project, sourceFiles.map((sourceFile) => sourceFile.fileName), root)
  const diagnostics = [...discovered.diagnostics, ...duplicateIdentityDiagnostics(discovered.candidates)]
  return diagnostics.length > 0
    ? Effect.succeed({ diagnostics, artifacts: [], manifest: undefined })
    : emitDiscovered(project, tsconfigPath, sourceFiles, inputFiles, discovered.candidates)
}

const emitDiscovered = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
  candidates: ReadonlyArray<Candidate>,
): Effect.Effect<CompileResult, Schema.SchemaError, Digest.Digest> =>
  candidates.length === 0
    ? Effect.succeed(failure('No Workflow.make decision roots were discovered'))
    : emitCandidates(project, tsconfigPath, sourceFiles, inputFiles, candidates)

const checkSemantics = (
  project: Project,
  tsconfigPath: string,
  sourceFiles: ReadonlyArray<SourceFile>,
  inputFiles: ReadonlyArray<SourceFile>,
): Effect.Effect<CompileResult, Schema.SchemaError, Digest.Digest> => {
  const diagnostics = project.program.getSemanticDiagnostics(sourceFiles.map((sourceFile) => sourceFile.fileName))
  return diagnostics.length > 0
    ? Effect.succeed(diagnosticsFailure(diagnostics, projectRoot(tsconfigPath)))
    : discoverCandidates(project, tsconfigPath, sourceFiles, inputFiles)
}

const compileSources = (
  project: Project,
  tsconfigPath: string,
): Effect.Effect<CompileResult, Schema.SchemaError, Digest.Digest> => {
  const root = projectRoot(tsconfigPath)
  const allNames = [...project.program.getSourceFileNames()].sort()
  const names = allNames.filter((file) => isProjectSource(root, file))
  if (names.length === 0) return Effect.succeed(failure('The TypeScript project contains no source files'))
  const sourceFiles = names.map((file) => project.program.getSourceFile(file))
    .filter((sourceFile): sourceFile is SourceFile => sourceFile !== undefined)
  const inputFiles = allNames.map((file) => project.program.getSourceFile(file))
    .filter((sourceFile): sourceFile is SourceFile => sourceFile !== undefined)
  return checkSemantics(project, tsconfigPath, sourceFiles, inputFiles)
}

export const compileProject = (options: CompileProjectOptions): Effect.Effect<CompileResult, Schema.SchemaError> =>
  Effect.gen(function*() {
    const tsconfigPath = portablePath(options.tsconfigPath)
    const api = new API({ cwd: projectRoot(tsconfigPath) })
    try {
      const snapshot = api.createSnapshot({ openProjects: [tsconfigPath] })
      const project = snapshot.getConfiguredProject(tsconfigPath)
      return project === undefined
        ? failure('No configured TypeScript project was discovered')
        : yield* compileSources(project, tsconfigPath)
    } finally {
      api.close()
    }
  }).pipe(Effect.provide(Digest.layerWebCrypto))
