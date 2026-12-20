import { CompilerManifest, WorkflowId } from '@systemfsoftware/cell-compiler'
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
})
