import { Schema as S } from 'effect'

export const Options = S.Struct({})

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

/**
 * Effect's schema declaration annotation keys. Installed Effect 4.2.2 reads
 * `toCodecArbitrary`; `toArbitrary` is the earlier spelling and is refused in
 * the same annotation positions.
 */
export const ANNOTATION_KEYS: readonly string[] = ['toCodecArbitrary', 'toArbitrary']

const GENERATION_ALTERNATIVES =
  "put a real limit on the schema with a check (S.String.check(S.isPattern(...)) or S.makeFilter(pred, { arbitraryConstraint })), name two fields that must sometimes be equal in the property's matchingFields, ask for larger inputs with arbitrary: { size }, or decode the raw value before the decision" as const

export const ANNOTATION_EXPECTED =
  'a production schema whose generated values come only from its own shape and checks, with no hand-written generator attached' as const
export const ANNOTATION_ACTUAL_TEMPLATE = 'a {{key}} annotation on a production schema' as const
export const ANNOTATION_FIX_TEMPLATE = `delete {{key}} from this annotation; ${GENERATION_ALTERNATIVES}` as const

export const IMPORT_EXPECTED =
  'production source that imports no value generator from effect/Arbitrary, effect/testing/FastCheck or fast-check' as const
export const IMPORT_ACTUAL_TEMPLATE = '{{form}} in production source' as const
export const IMPORT_FIX = `delete this generator import; ${GENERATION_ALTERNATIVES}` as const

export const USE_EXPECTED =
  'production source that never uses effect/Arbitrary, Schema.toArbitrary or FastCheck at run time' as const
export const USE_ACTUAL_TEMPLATE = 'a use of {{member}} in production source' as const
export const USE_FIX = `delete this generator use; ${GENERATION_ALTERNATIVES}` as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Production source carries no hand-written schema generator: no toCodecArbitrary or toArbitrary annotation, and no import or use of effect/Arbitrary, Schema.toArbitrary, fast-check or effect/testing/FastCheck. Test files, __tests__, __fixtures__, test-types and in-source import.meta.vitest blocks are out of scope; a package whose own purpose is generating values turns the rule off in its own lint config.',
  },
  schema: [Options],
  messages: {
    arbitraryAnnotation: MESSAGE,
    arbitraryImport: MESSAGE,
    arbitraryUse: MESSAGE,
  },
} as const
