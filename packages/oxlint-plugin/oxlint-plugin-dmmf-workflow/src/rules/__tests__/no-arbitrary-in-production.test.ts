import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { noArbitraryInProduction } from '../no-arbitrary-in-production.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      lang: 'ts',
    },
  },
})

const FILENAME = '/repo/pkg/src/command.schema.ts'

const ANNOTATION_EXPECTED =
  'a production schema whose generated values come only from its own shape and checks, with no hand-written generator attached'
const GENERATION_ALTERNATIVES =
  "put a real limit on the schema with a check (S.String.check(S.isPattern(...)) or S.makeFilter(pred, { arbitraryConstraint })), name two fields that must sometimes be equal in the property's matchingFields, ask for larger inputs with arbitrary: { size }, or decode the raw value before the decision"
const ANNOTATION_FIX = (key: string) => `delete ${key} from this annotation; ${GENERATION_ALTERNATIVES}`

const IMPORT_EXPECTED =
  'production source that imports no value generator from effect/Arbitrary, effect/testing/FastCheck or fast-check'
const IMPORT_FIX = `delete this generator import; ${GENERATION_ALTERNATIVES}`

const USE_EXPECTED = 'production source that never uses effect/Arbitrary, Schema.toArbitrary or FastCheck at run time'
const USE_FIX = `delete this generator use; ${GENERATION_ALTERNATIVES}`

const annotationError = (key: string) => ({
  messageId: 'arbitraryAnnotation' as const,
  data: {
    name: key,
    expected: ANNOTATION_EXPECTED,
    actual: `a ${key} annotation on a production schema`,
    fix: ANNOTATION_FIX(key),
  },
})

const importError = (name: string, form: string) => ({
  messageId: 'arbitraryImport' as const,
  data: {
    name,
    expected: IMPORT_EXPECTED,
    actual: `${form} in production source`,
    fix: IMPORT_FIX,
  },
})

const useError = (member: string) => ({
  messageId: 'arbitraryUse' as const,
  data: {
    name: `a use of ${member}`,
    expected: USE_EXPECTED,
    actual: `a use of ${member} in production source`,
    fix: USE_FIX,
  },
})

const BANNED_SOURCE = `import * as S from 'effect/Schema'
import * as fc from 'fast-check'
export const Id = S.String.annotate({ toCodecArbitrary: () => fc.string() })
`

const GENERATOR_IMPORT_CODE = `import * as fc from 'fast-check'
export const draw = fc.integer()`

const ROLE_SETTINGS = (role: 'test-library' | 'vitest-runner') =>
  ({
    '@systemfsoftware/oxlint-plugin-test-discipline': { role },
  }) as const

ruleTester.run('no-arbitrary-in-production', noArbitraryInProduction, {
  valid: [
    {
      name: 'Should_Pass_When_TheSchemaStatesOnlyItsOwnChecksAndConstraints',
      code: `import * as S from 'effect/Schema'
export const Id = S.String.check(S.isPattern(/^[0-9A-HJKMNP-TV-Z]{26}$/))
export const Positive = S.makeFilter((n: number) => n > 0, { arbitraryConstraint: { minimum: 1 } })
export const Command = S.Struct({ id: Id, count: Positive })`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_ASchemaClassIsUnannotated',
      code: `import * as S from 'effect/Schema'
export class Command extends S.TaggedClass<Command>()('Command', { id: S.String }) {}`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_TheCodecCarriesNoGenerator',
      code: `import * as S from 'effect/Schema'
export const Id = S.String.annotate({ identifier: 'Id', description: 'an id' })
export const Encoded = S.declare((value): value is string => typeof value === 'string', {
  toCodecJson: () => S.String,
})`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_ADomainFieldIsNamedToArbitrary',
      code: `import * as S from 'effect/Schema'
export const Command = S.Struct({ toArbitrary: S.String, toCodecArbitrary: S.Boolean })`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_ArbitraryIsALocalBinding',
      code: `const Arbitrary = { schema: (value: unknown) => value }
export const drawn = Arbitrary.schema('x')`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_ALocalBindingShadowsTheSchemaModule',
      code: `import { Schema } from 'effect'
export const draw = (Schema: { readonly toArbitrary: () => unknown }) => Schema.toArbitrary()`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_ALocalObjectWithItsOwnAnnotateIsCalled',
      code: `const builder = {
  annotate(meta: Record<string, unknown>) {
    return meta
  },
}
export const result = builder.annotate({ toCodecArbitrary: () => 'id' })`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_TheAnnotationSpreadsAnObjectWithoutAGenerator',
      code: `import * as S from 'effect/Schema'
const meta = { description: 'an id', toCodecJson: () => S.String }
export const Id = S.String.annotate({ ...meta, identifier: 'Id' })`,
      filename: FILENAME,
    },
    {
      name: 'Should_Pass_When_TheGeneratorImportsAreTypeOnly',
      code: `import type { Arbitrary } from 'effect/Arbitrary'
import type * as fc from 'fast-check'
import { type FastCheck } from 'effect/testing'
export type Drawn = Arbitrary.Arbitrary<string>
export type Check = FastCheck.Arbitrary<unknown>
export type Run = fc.Arbitrary<unknown>`,
      filename: FILENAME,
    },
    {
      name: 'Should_Ignore_When_TheFileIsATestFile',
      code: BANNED_SOURCE,
      filename: '/repo/pkg/src/command.test.ts',
    },
    {
      name: 'Should_Ignore_When_TheAnnotationSitsInAnInSourceTestBlock',
      code: `import * as S from 'effect/Schema'
export const Id = S.String.check(S.isPattern(/^a$/))
if (import.meta.vitest !== void 0) {
  const Generated = S.String.annotate({ toCodecArbitrary: () => 'x' })
  const load = async () => await import('fast-check')
  void Generated
  void load
}`,
      filename: FILENAME,
    },
    {
      name: 'Should_Ignore_When_TheFileIsAHelperUnderTests',
      code: GENERATOR_IMPORT_CODE,
      filename: '/repo/pkg/tests/arbitraries.ts',
    },
    {
      name: 'Should_Ignore_When_TheFileIsAFixtureUnderFixtures',
      code: GENERATOR_IMPORT_CODE,
      filename: '/repo/pkg/__fixtures__/arbitraries.ts',
    },
    {
      name: 'Should_Ignore_When_ThePackageDeclaresTheTestLibraryRole',
      code: GENERATOR_IMPORT_CODE,
      filename: '/repo/pkg/src/linearizable.ts',
      settings: ROLE_SETTINGS('test-library'),
    },
    {
      name: 'Should_Ignore_When_ThePackageDeclaresTheVitestRunnerRole',
      code: GENERATOR_IMPORT_CODE,
      filename: '/repo/pkg/src/engine.ts',
      settings: ROLE_SETTINGS('vitest-runner'),
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_ACommandClassFieldCarriesAToCodecArbitraryAnnotation',
      code: `import * as S from 'effect/Schema'
export class Command extends S.TaggedClass<Command>()('Command', {
  id: S.String.annotate({ toCodecArbitrary: () => 'id' }),
}) {}`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_ASharedSchemaCarriesAToCodecArbitraryAnnotation',
      code: `import * as S from 'effect/Schema'
export const Shared = S.String.annotate({ toCodecArbitrary: () => 'shared' })
export class Command extends S.TaggedClass<Command>()('Command', { id: Shared }) {}`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_ASchemaDeclareCarriesAToCodecArbitraryAnnotation',
      code: `import { Schema as S } from 'effect'
const declare = S.declare
export const Ulid = declare((value): value is string => typeof value === 'string', {
  toCodecArbitrary: () => 'ulid',
})`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_ASchemaCarriesTheEarlierToArbitraryAnnotation',
      code: `import * as S from 'effect/Schema'
export const Shared = S.String.annotate({ toArbitrary: () => 'legacy' })`,
      filename: FILENAME,
      errors: [annotationError('toArbitrary')],
    },
    {
      name: 'Should_Report_When_TheAnnotationObjectIsBoundToAConstant',
      code: `import * as S from 'effect/Schema'
const annotations = { toCodecArbitrary: () => 'id' }
export const Id = S.String.annotate(annotations)`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_TheAnnotatedSchemaIsImportedFromAnotherFile',
      code: `import { Id } from './id.schema.js'
export const Annotated = Id.annotate({ toCodecArbitrary: () => 'id' })`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_TheAnnotatedSchemaIsALocalConstantBuiltFromSchema',
      code: `import * as S from 'effect/Schema'
const Id = S.String.check(S.isPattern(/^[a-z]+$/))
export const Annotated = Id.annotate({ toCodecArbitrary: () => 'id' })`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_AnnotationsSpreadAConstantWithAGenerator',
      code: `import * as S from 'effect/Schema'
const arbMeta = { toCodecArbitrary: () => 'id' }
export const A = S.String.annotate({ ...arbMeta })
export const B = S.String.annotate({ ...arbMeta })`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_TheSchemaAnnotateFunctionIsNamedImport',
      code: `import { annotate } from 'effect/Schema'
import * as S from 'effect/Schema'
export const Id = annotate({ toCodecArbitrary: () => 'id' })(S.String)`,
      filename: FILENAME,
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_TheCommandIsBuiltFromAnAnnotatedSharedSchema',
      code: `import * as S from 'effect/Schema'
const Ulid = S.declare((value): value is string => typeof value === 'string', {
  toCodecArbitrary: () => 'ulid',
})
export class Command extends S.TaggedClass<Command>()('Command', { id: Ulid }) {}`,
      filename: '/repo/pkg/src/command.schema.ts',
      errors: [annotationError('toCodecArbitrary')],
    },
    {
      name: 'Should_Report_When_EffectArbitraryIsImportedAsANamespace',
      code: `import * as Arbitrary from 'effect/Arbitrary'
export const draw = Arbitrary.schema(Command)`,
      filename: FILENAME,
      errors: [importError('an import of effect/Arbitrary', 'a value import of effect/Arbitrary')],
    },
    {
      name: 'Should_Report_When_ArbitraryIsImportedThroughAnAlias',
      code: `import { Arbitrary as A } from 'effect'
export const draw = A.schema(Command)`,
      filename: FILENAME,
      errors: [importError('an import of Arbitrary from effect', 'an import of Arbitrary from effect')],
    },
    {
      name: 'Should_Report_When_FastCheckIsImportedAsANamespace',
      code: `import * as fc from 'fast-check'
export const draw = fc.integer()`,
      filename: FILENAME,
      errors: [importError('an import of fast-check', 'a value import of fast-check')],
    },
    {
      name: 'Should_Report_When_FastCheckIsImportedThroughAnAlias',
      code: `import { FastCheck as fc } from 'effect/testing'
export const draw = fc.sample(Command)`,
      filename: FILENAME,
      errors: [importError('an import of FastCheck from effect/testing', 'an import of FastCheck from effect/testing')],
    },
    {
      name: 'Should_Report_When_ArbitraryIsReExportedFromEffect',
      code: `export { Arbitrary } from 'effect'`,
      filename: FILENAME,
      errors: [importError('a re-export of Arbitrary from effect', 'a re-export of Arbitrary from effect')],
    },
    {
      name: 'Should_Report_When_SchemaToArbitraryIsUsedThroughANamespaceImport',
      code: `import * as S from 'effect/Schema'
export const draw = S.toArbitrary(Command)`,
      filename: FILENAME,
      errors: [useError('Schema.toArbitrary')],
    },
    {
      name: 'Should_Report_When_SchemaToArbitraryIsUsedThroughAnEffectRootAlias',
      code: `import { Schema as S } from 'effect'
export const draw = S.toArbitrary(Command)`,
      filename: FILENAME,
      errors: [useError('Schema.toArbitrary')],
    },
    {
      name: 'Should_Report_When_EffectRootArbitraryIsUsedAsANamespaceMember',
      code: `import * as Effect from 'effect'
export const draw = Effect.Arbitrary.schema(Command)`,
      filename: FILENAME,
      errors: [useError('Arbitrary')],
    },
    {
      name: 'Should_Report_When_FastCheckIsLoadedDynamically',
      code: `export const load = async () => (await import('fast-check')).default`,
      filename: FILENAME,
      errors: [importError('a dynamic import of fast-check', "import('fast-check') at run time")],
    },
    {
      name: 'Should_Report_When_TheSameImportSitsInSrcOfAPackageWithoutRole',
      code: GENERATOR_IMPORT_CODE,
      filename: '/repo/pkg/src/linearizable.ts',
      errors: [importError('an import of fast-check', 'a value import of fast-check')],
    },
  ],
})
