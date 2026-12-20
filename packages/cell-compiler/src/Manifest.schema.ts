import { Schema } from 'effect'

export const WorkflowId = Schema.String.pipe(Schema.brand('CellCompilerWorkflowId'))
export type WorkflowId = typeof WorkflowId.Type

export const MarkerSymbol = Schema.String.pipe(Schema.brand('CellCompilerMarkerSymbol'))
export type MarkerSymbol = typeof MarkerSymbol.Type

const sourceSpanOrder = Schema.makeFilter(
  (span: { readonly start: number; readonly end: number }) => span.start <= span.end,
  { expected: 'source span with start <= end', arbitrary: { residual: true } },
)

export const SourceSpan = Schema.Struct({
  start: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  end: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
}).check(sourceSpanOrder)
export type SourceSpan = typeof SourceSpan.Type

export const SymbolReference = Schema.Struct({
  symbol: MarkerSymbol,
  sourcePath: Schema.String,
  sourceSpan: SourceSpan,
  emittedPath: Schema.String,
})
export type SymbolReference = typeof SymbolReference.Type

export const DecisionMarker = Schema.Struct({
  role: Schema.Literal('decision'),
  name: Schema.String,
  workflowId: WorkflowId,
  symbol: MarkerSymbol,
  sourcePath: Schema.String,
  sourceSpan: SourceSpan,
  emittedPath: Schema.String,
  schemaReferences: Schema.Array(SymbolReference),
  reachablePureSymbols: Schema.Array(SymbolReference),
})
export type DecisionMarker = typeof DecisionMarker.Type

export const CompilerInput = Schema.Struct({
  sourcePath: Schema.String,
  sha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
})
export type CompilerInput = typeof CompilerInput.Type

export const CompilerManifest = Schema.Struct({
  version: Schema.Literal('cell-compiler/v1'),
  sourcePaths: Schema.Array(Schema.String),
  watchPaths: Schema.Array(Schema.String),
  emittedPaths: Schema.Array(Schema.String),
  inputs: Schema.Array(CompilerInput),
  inputHash: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  markers: Schema.Array(DecisionMarker),
})
export type CompilerManifest = typeof CompilerManifest.Type

export const CompilerDiagnostic = Schema.Struct({
  filePath: Schema.Union([Schema.String, Schema.Undefined]),
  start: Schema.Union([Schema.Int, Schema.Undefined]),
  message: Schema.String,
  root: Schema.optional(Schema.String),
  chain: Schema.optional(Schema.Array(Schema.String)),
  span: Schema.optional(SourceSpan),
  rule: Schema.optional(Schema.String),
  replacement: Schema.optional(Schema.String),
})
export type CompilerDiagnostic = typeof CompilerDiagnostic.Type

export const CompiledArtifact = Schema.Struct({
  path: Schema.String,
  sourcePath: Schema.Union([Schema.String, Schema.Undefined]),
  text: Schema.String,
})
export type CompiledArtifact = typeof CompiledArtifact.Type

export const Compiled = Schema.TaggedStruct('Compiled', {
  artifacts: Schema.Array(CompiledArtifact),
  manifest: CompilerManifest,
  diagnostics: Schema.optional(Schema.Never),
})
export type Compiled = typeof Compiled.Type

export const Failed = Schema.TaggedStruct('Failed', {
  diagnostics: Schema.NonEmptyArray(CompilerDiagnostic),
  artifacts: Schema.optional(Schema.Never),
  manifest: Schema.optional(Schema.Never),
})
export type Failed = typeof Failed.Type

export const CompileResult = Schema.Union([Compiled, Failed])
export type CompileResult = typeof CompileResult.Type

const decodeSourceSpan = (span: { readonly start: number; readonly end: number }) =>
  Schema.decodeResult(SourceSpan)(span)

if (import.meta.vitest !== void 0) {
  const { isSuccess } = await import('effect/Result')
  const { it } = await import('@systemfsoftware/vitest')

  it.prop(
    '∀span_DecodeSourceSpan_=OrderedNonNegative',
    {
      of: [Schema.Struct({ start: Schema.Int, end: Schema.Int })],
      subject: decodeSourceSpan,
    },
    (subject, [span]) =>
      isSuccess(subject(span)) ===
        [span.start >= 0, span.end >= 0, span.start <= span.end].every(Boolean),
  )
}
