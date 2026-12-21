import {
  type CompilerDiagnostic,
  type CompileResult,
  CompilerManifest,
  type Marker,
  MarkerId,
} from '@systemfsoftware/cell-compiler'
import { Effect, Schema } from 'effect'
import { describe, expect, it } from 'tstyche'

declare const input: string

describe('manifest surface', () => {
  it('brands stable workflow identity and keeps decoding free of services', () => {
    expect('roots.ts#first').type.not.toBeAssignableTo<MarkerId>()
    expect(Schema.decodeUnknownEffect(CompilerManifest)(input)).type.toBe<
      Effect.Effect<CompilerManifest, Schema.SchemaError, never>
    >()
  })

  it('rejects an unbranded decision marker', () => {
    expect<Omit<Marker, 'markerId'> & { markerId: string }>().type.not.toBeAssignableTo<Marker>()
  })

  it('rejects a decision marker without its emitted artifact', () => {
    type DecisionMarker = Extract<Marker, { role: 'decision' }>
    expect<Omit<DecisionMarker, 'emittedPath'>>().type.not.toBeAssignableTo<DecisionMarker>()
  })

  it('requires a diagnostic rule', () => {
    expect<Omit<CompilerDiagnostic, 'rule'>>().type.not.toBeAssignableTo<CompilerDiagnostic>()
  })

  it('requires a diagnostic recovery action', () => {
    expect<Omit<CompilerDiagnostic, 'replacement'>>().type.not.toBeAssignableTo<CompilerDiagnostic>()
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
