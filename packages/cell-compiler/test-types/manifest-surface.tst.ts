import {
  type CompilerDiagnostic,
  type CompileResult,
  CompilerManifest,
  type DecisionMarker,
  WorkflowId,
} from '@systemfsoftware/cell-compiler'
import { Effect, Schema } from 'effect'
import { describe, expect, it } from 'tstyche'

declare const input: string

describe('manifest surface', () => {
  it('brands stable workflow identity and keeps decoding free of services', () => {
    expect('roots.ts#first').type.not.toBeAssignableTo<WorkflowId>()
    expect(Schema.decodeUnknownEffect(CompilerManifest)(input)).type.toBe<
      Effect.Effect<CompilerManifest, Schema.SchemaError, never>
    >()
  })

  it('rejects an unbranded decision marker', () => {
    expect<Omit<DecisionMarker, 'workflowId'> & { workflowId: string }>().type.not.toBeAssignableTo<DecisionMarker>()
  })

  it('rejects diagnostics attached to a compiled result', () => {
    expect<{
      _tag: 'Compiled'
      artifacts: []
      manifest: CompilerManifest
      diagnostics: []
    }>().type.not.toBeAssignableTo<CompileResult>()
  })

  it('rejects a failed result without a diagnostic', () => {
    expect<{ _tag: 'Failed'; diagnostics: [] }>().type.not.toBeAssignableTo<CompileResult>()
  })

  it('rejects a manifest attached to a failed result', () => {
    expect<{
      _tag: 'Failed'
      diagnostics: [CompilerDiagnostic]
      manifest: CompilerManifest
    }>().type.not.toBeAssignableTo<CompileResult>()
  })
})
