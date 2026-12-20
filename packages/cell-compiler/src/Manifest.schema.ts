import { Schema } from 'effect'

export const WorkflowId = Schema.String.pipe(Schema.brand('CellCompilerWorkflowId'))
export type WorkflowId = typeof WorkflowId.Type

export const MarkerSymbol = Schema.String.pipe(Schema.brand('CellCompilerMarkerSymbol'))
export type MarkerSymbol = typeof MarkerSymbol.Type

export const SourceSpan = Schema.Struct({
  start: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  end: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
})
export type SourceSpan = typeof SourceSpan.Type

export const DecisionMarker = Schema.Struct({
  role: Schema.Literal('decision'),
  name: Schema.String,
  workflowId: WorkflowId,
  symbol: MarkerSymbol,
  sourcePath: Schema.String,
  sourceSpan: SourceSpan,
  emittedPath: Schema.String,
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
  emittedPaths: Schema.Array(Schema.String),
  inputs: Schema.Array(CompilerInput),
  inputHash: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  markers: Schema.Array(DecisionMarker),
})
export type CompilerManifest = typeof CompilerManifest.Type
