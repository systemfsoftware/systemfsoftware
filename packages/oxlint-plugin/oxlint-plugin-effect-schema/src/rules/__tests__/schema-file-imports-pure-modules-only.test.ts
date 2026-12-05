import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterAll } from 'vitest'

import { createRuleTester } from './_tester.js'

import {
  BARREL_ACTUAL,
  PURE_IMPORT_ACTUAL,
  PURE_IMPORT_EXPECTED,
  PURE_IMPORT_FIX,
  RUNTIME_USE_ACTUAL,
} from '../schema-file-imports-pure-modules-only.config.js'
import { schemaFileImportsPureModulesOnly } from '../schema-file-imports-pure-modules-only.js'

const ruleTester = createRuleTester()

const importError = (source: string) => ({
  messageId: 'nonPureImport',
  data: {
    name: 'a value import',
    expected: PURE_IMPORT_EXPECTED,
    actual: PURE_IMPORT_ACTUAL.replace('{{source}}', source),
    fix: PURE_IMPORT_FIX,
  },
})

const barrelError = (source: string, names: string) => ({
  messageId: 'nonPureImport',
  data: {
    name: 'a value import',
    expected: PURE_IMPORT_EXPECTED,
    actual: BARREL_ACTUAL.replace('{{source}}', source).replace('{{names}}', names),
    fix: PURE_IMPORT_FIX,
  },
})

const barrelReexportError = (source: string, names: string) => ({
  ...barrelError(source, names),
  data: { ...barrelError(source, names).data, name: 'a re-export' },
})

const reexportError = (source: string) => ({
  messageId: 'nonPureImport',
  data: {
    name: 'a re-export',
    expected: PURE_IMPORT_EXPECTED,
    actual: PURE_IMPORT_ACTUAL.replace('{{source}}', source),
    fix: PURE_IMPORT_FIX,
  },
})

const dynamicImportError = (source: string) => ({
  messageId: 'nonPureImport',
  data: {
    name: 'a dynamic import',
    expected: PURE_IMPORT_EXPECTED,
    actual: PURE_IMPORT_ACTUAL.replace('{{source}}', source),
    fix: PURE_IMPORT_FIX,
  },
})

const requireError = (source: string) => ({
  messageId: 'nonPureImport',
  data: {
    name: 'a require call',
    expected: PURE_IMPORT_EXPECTED,
    actual: PURE_IMPORT_ACTUAL.replace('{{source}}', source),
    fix: PURE_IMPORT_FIX,
  },
})

const runtimeError = (name: string, use: string) => ({
  messageId: 'nonPureImport',
  data: {
    name,
    expected: PURE_IMPORT_EXPECTED,
    actual: RUNTIME_USE_ACTUAL.replace('{{use}}', use),
    fix: PURE_IMPORT_FIX,
  },
})

const memberError = (use: string) => runtimeError('a use of Runtime', use)

const SCHEMA_FILE = '/repo/pkg/src/domain.schema.ts'

ruleTester.run('schema-file-imports-pure-modules-only', schemaFileImportsPureModulesOnly, {
  valid: [
    {
      name: 'Should_Pass_When_RootRuntimeSetsErrorExitCodeOnATaggedError',
      code: `import { Runtime, Schema } from 'effect'
export class Failed extends Schema.TaggedError<Failed>()('Failed', { message: Schema.String }) {
  readonly [Runtime.errorExitCode] = 2
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_RuntimeNamespaceSetsBothErrorMarkers',
      code: `import * as Runtime from 'effect/Runtime'
export class Failed extends Error {
  readonly [Runtime.errorExitCode] = 2
  readonly [Runtime.errorReported] = false
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_ErrorMarkersAreNamedImportsFromRuntime',
      code: `import { errorExitCode, errorReported } from 'effect/Runtime'
export class Failed extends Error {
  readonly [errorExitCode] = 2
  readonly [errorReported] = false
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_RuntimeMarkerIsAlsoNamedInATypePosition',
      code: `import { Runtime, Schema } from 'effect'
export class Failed extends Schema.TaggedError<Failed>()('Failed', {}) {
  readonly [Runtime.errorExitCode] = 2
}
export type Code = typeof Runtime.errorExitCode`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_ImportEqualsRuntimeSetsErrorExitCode',
      code: `import R = require('effect/Runtime')
export class Failed extends Error {
  readonly [R.errorExitCode] = 2
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_ImportEqualsAliasesARuntimeMarker',
      code: `import { Runtime } from 'effect'
import code = Runtime.errorExitCode
export class Failed extends Error {
  readonly [code] = 2
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_AnotherObjectHasARequireMethod',
      code: `declare const registry: { require: (key: string) => number }
export const port = registry.require('port')`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_RuntimeTypeOrMarkerIsReExported',
      code: `import { Runtime } from 'effect'
export type { Runtime }
export { errorExitCode } from 'effect/Runtime'
export { Schema } from 'effect'
export class Failed extends Error {
  readonly [Runtime.errorExitCode] = 2
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Ignore_When_NonSchemaFileRunsTheRuntime',
      code: `import { Runtime } from 'effect'
export const run = Runtime.makeRunMain(() => {})`,
      filename: '/repo/pkg/src/main.ts',
    },
    {
      name: 'Should_Pass_When_BareEffectImportIsAllPureRootNames',
      code: `import { Schema, Effect, pipe, Array as Arr } from 'effect'
export const S = Schema`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_BareEffectBindsSchemaFamilyNames',
      code: `import { Schema, SchemaGetter, SchemaIssue, SchemaTransformation } from 'effect'
export const x = [Schema, SchemaGetter, SchemaIssue, SchemaTransformation]`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_EncodingBarrelBindsCodecNames',
      code: `import { Base64, Hex } from 'effect/encoding'
export const x = [Base64.encode, Hex.encode]`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_PureFacadeSubpathIsImported',
      code: `import * as Option from 'effect/Option'
export const x = Option.some(1)`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_EffectIsImportedFromEffectSubpath',
      code: `import * as Effect from 'effect/Effect'
export const x = Effect.succeed(1)`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_PipeableAndPlatformErrorAreImported',
      code: `import { pipeArguments } from 'effect/Pipeable'
import * as PlatformError from 'effect/PlatformError'
import { Pipeable } from 'effect'
export const x = [pipeArguments, PlatformError.systemError, Pipeable]`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_SchemaFamilySubpathIsImported',
      code: `import * as SchemaAST from 'effect/SchemaAST'
import * as SchemaGetter from 'effect/SchemaGetter'
import * as Hex from 'effect/encoding/Hex'
export const x = [SchemaAST, SchemaGetter, Hex]`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_ArbitraryModuleForToCodecArbitraryIsImported',
      code: `import * as Arbitrary from 'effect/Arbitrary'
export const x = Arbitrary.schema`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_RelativeSchemaJsIsImported',
      code: `import { Foo } from './foo.schema.js'
export const x = Foo`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_RelativeParentSchemaTsIsImported',
      code: `import { Foo } from '../shared/foo.schema.ts'
export const x = Foo`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_WorkspacePackageIsImported',
      code: `import { Spec } from '@systemfsoftware/effect-daemon-spec'
export const x = Spec`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_ImportIsTypeOnlyDeclaration',
      code: `import type { Foo } from './foo.js'
export type Bar = Foo`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_EverySpecifierIsTypeOnly',
      code: `import { type Foo } from './foo.js'
export type Bar = Foo`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_SpecifierIsTypeOnlyAndSiblingIsPure',
      code: `import { type Foo, Schema } from 'effect'
export const x = [Schema, 0 as unknown as Foo]`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_TypeOnlyImportNamesAnIoBuiltin',
      code: `import type { Stats } from 'node:fs'
export type S = Stats`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_ExportIsTypeOnly',
      code: `export type { Foo } from './foo.js'`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_ExportSpecifierIsTypeOnly',
      code: `export { type Foo } from './foo.js'`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Ignore_When_DynamicImportInsideVitestBlock',
      code: `if (import.meta.vitest) {
  void import('node:fs')
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Ignore_When_RequireInsideVitestBlock',
      code: `if (import.meta.vitest !== void 0) {
  const fs = require('node:fs')
  void fs
}`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_DynamicImportIsAnAllowedSchemaFamilySubpath',
      code: `const loaded = import('effect/Schema')
export const x = loaded`,
      filename: SCHEMA_FILE,
    },
    {
      name: 'Should_Ignore_When_DynamicImportIsInANonSchemaFile',
      code: `const loaded = import('node:fs')
export const x = loaded`,
      filename: '/repo/pkg/src/domain.ts',
    },
    {
      name: 'Should_Ignore_When_FileIsNotASchemaFile',
      code: `import * as fs from 'node:fs'
export const x = fs`,
      filename: '/repo/pkg/src/domain.ts',
    },
    {
      name: 'Should_Ignore_When_LocalReexportHasNoSource',
      code: `const x = 1
export { x }`,
      filename: SCHEMA_FILE,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_RuntimeMakeRunMainIsUsed',
      code: `import { Runtime } from 'effect'
export const run = Runtime.makeRunMain(() => {})`,
      filename: SCHEMA_FILE,
      errors: [memberError('`Runtime.makeRunMain`')],
    },
    {
      name: 'Should_Report_When_RuntimeTeardownAndReadersAreUsed',
      code: `import * as Runtime from 'effect/Runtime'
export const x = [Runtime.defaultTeardown, Runtime.InterruptExitCode, Runtime.getErrorExitCode, Runtime.getErrorReported]`,
      filename: SCHEMA_FILE,
      errors: [
        memberError('`Runtime.defaultTeardown`'),
        memberError('`Runtime.InterruptExitCode`'),
        memberError('`Runtime.getErrorExitCode`'),
        memberError('`Runtime.getErrorReported`'),
      ],
    },
    {
      name: 'Should_Report_When_RuntimeBindingIsUsedAsAValue',
      code: `import { Runtime } from 'effect'
const R = Runtime
const f = (x: unknown) => x
f(Runtime)
const spread = { ...Runtime }
const { makeRunMain } = Runtime
export const x = [R, spread, makeRunMain]`,
      filename: SCHEMA_FILE,
      errors: [
        memberError('`Runtime` as a value'),
        memberError('`Runtime` as a value'),
        memberError('`Runtime` as a value'),
        memberError('`Runtime` as a value'),
      ],
    },
    {
      name: 'Should_Report_When_RuntimeMemberIsComputed',
      code: `import { Runtime } from 'effect'
export class Failed extends Error {
  readonly [Runtime['errorExitCode']] = 2
}`,
      filename: SCHEMA_FILE,
      errors: [memberError('a computed member of `Runtime`')],
    },
    {
      name: 'Should_Report_When_RuntimeNamedImportIsNotAnErrorMarker',
      code: `import { errorExitCode, makeRunMain } from 'effect/Runtime'
export const x = [errorExitCode, makeRunMain]`,
      filename: SCHEMA_FILE,
      errors: [runtimeError('a value import', '`makeRunMain` from effect/Runtime')],
    },
    {
      name: 'Should_Report_When_RootRuntimeIsImportedButNeverUsed',
      code: `import { Runtime, Schema } from 'effect'
export const S = Schema.String`,
      filename: SCHEMA_FILE,
      errors: [memberError('an unused import of `Runtime`')],
    },
    {
      name: 'Should_Report_When_RuntimeNamespaceIsImportedButNeverUsed',
      code: `import * as R from 'effect/Runtime'
export const x = 1`,
      filename: SCHEMA_FILE,
      errors: [memberError('an unused import of `R`')],
    },
    {
      name: 'Should_Report_When_RuntimeIsImportedForSideEffectsOnly',
      code: `import 'effect/Runtime'
import {} from 'effect/Runtime'
export const x = 1`,
      filename: SCHEMA_FILE,
      errors: [importError('effect/Runtime'), importError('effect/Runtime')],
    },
    {
      name: 'Should_Report_When_AliasedRuntimeReachesMakeRunMain',
      code: `import { Runtime as R } from 'effect'
export const run = R.makeRunMain(() => {})`,
      filename: SCHEMA_FILE,
      errors: [memberError('`R.makeRunMain`')],
    },
    {
      name: 'Should_Report_When_EffectBarrelIsImportedDynamicallyOrRequired',
      code: `export const a = import('effect')
export const b = require('effect')`,
      filename: SCHEMA_FILE,
      errors: [dynamicImportError('effect'), requireError('effect')],
    },
    {
      name: 'Should_Report_When_RuntimeIsImportedWithImportEquals',
      code: `import R = require('effect/Runtime')
export const run = R.makeRunMain(() => {})`,
      filename: SCHEMA_FILE,
      errors: [memberError('`R.makeRunMain`')],
    },
    {
      name: 'Should_Report_When_IoModuleIsImportedWithImportEquals',
      code: `import fs = require('node:fs')
export const x = fs`,
      filename: SCHEMA_FILE,
      errors: [{ ...importError('node:fs'), data: { ...importError('node:fs').data, name: 'a require import' } }],
    },
    {
      name: 'Should_Report_When_ImportEqualsAliasesARuntimeMember',
      code: `import { Runtime } from 'effect'
import run = Runtime.makeRunMain
export const x = run`,
      filename: SCHEMA_FILE,
      errors: [memberError('`Runtime` as a value')],
    },
    {
      name: 'Should_Report_When_RuntimeIsLoadedThroughAMemberRequire',
      code: `export const a = module.require('effect/Runtime')
export const b = globalThis['require']('node:fs')`,
      filename: SCHEMA_FILE,
      errors: [requireError('effect/Runtime'), requireError('node:fs')],
    },
    {
      name: 'Should_Report_When_EffectBarrelReExportsRuntime',
      code: `export { Runtime } from 'effect'
export * from 'effect'
export * as E from 'effect'`,
      filename: SCHEMA_FILE,
      errors: [barrelReexportError('effect', 'Runtime'), reexportError('effect'), reexportError('effect')],
    },
    {
      name: 'Should_Report_When_RequireIsReachedThroughMainModule',
      code: `export const a = process.mainModule.require('effect/Runtime')
export const b = require.main.require('effect/Runtime')`,
      filename: SCHEMA_FILE,
      errors: [requireError('effect/Runtime'), requireError('effect/Runtime')],
    },
    {
      name: 'Should_Report_When_RuntimeIsDefaultImported',
      code: `import Runtime from 'effect/Runtime'
export const x = Runtime`,
      filename: SCHEMA_FILE,
      errors: [runtimeError('a value import', 'a default import of effect/Runtime')],
    },
    {
      name: 'Should_Report_When_RuntimeIsReachedDynamicallyOrReExported',
      code: `const a = import('effect/Runtime')
const b = require('effect/Runtime')
export { errorExitCode, makeRunMain } from 'effect/Runtime'
export * from 'effect/Runtime'
export const x = [a, b]`,
      filename: SCHEMA_FILE,
      errors: [
        dynamicImportError('effect/Runtime'),
        requireError('effect/Runtime'),
        barrelReexportError('effect/Runtime', 'makeRunMain'),
        reexportError('effect/Runtime'),
      ],
    },
    {
      name: 'Should_Report_When_RootRuntimeSitsBesideAnIoName',
      code: `import { Runtime, Layer } from 'effect'
export class Failed extends Error {
  readonly [Runtime.errorExitCode] = 2
}
export const x = Layer`,
      filename: SCHEMA_FILE,
      errors: [barrelError('effect', 'Layer')],
    },
    {
      name: 'Should_Report_When_NodeBuiltinIsImported',
      code: `import * as fs from 'node:fs'
export const x = fs`,
      filename: SCHEMA_FILE,
      errors: [importError('node:fs')],
    },
    {
      name: 'Should_Report_When_NodeBuiltinSubpathIsImported',
      code: `import { readFile } from 'node:fs/promises'
export const x = readFile`,
      filename: SCHEMA_FILE,
      errors: [importError('node:fs/promises')],
    },
    {
      name: 'Should_Report_When_RelativeNonSchemaModuleIsImported',
      code: `import { helper } from './helper.js'
export const x = helper`,
      filename: SCHEMA_FILE,
      errors: [importError('./helper.js')],
    },
    {
      name: 'Should_Report_When_RelativeWorkflowModuleIsImported',
      code: `import { decide } from './x.workflow.js'
export const x = decide`,
      filename: SCHEMA_FILE,
      errors: [importError('./x.workflow.js')],
    },
    {
      name: 'Should_Report_When_BareFastCheckIsImported',
      code: `import * as fc from 'fast-check'
export const x = fc`,
      filename: SCHEMA_FILE,
      errors: [importError('fast-check')],
    },
    {
      name: 'Should_Report_When_ThirdPartyPackageIsImported',
      code: `import { map } from 'lodash'
export const x = map`,
      filename: SCHEMA_FILE,
      errors: [importError('lodash')],
    },
    {
      name: 'Should_Report_When_SideEffectImportIsOutsideThePureSet',
      code: `import './side-effect.js'
export const x = 1`,
      filename: SCHEMA_FILE,
      errors: [importError('./side-effect.js')],
    },
    {
      name: 'Should_Report_When_BareEffectBindsAnIoName',
      code: `import { Layer } from 'effect'
export const x = Layer`,
      filename: SCHEMA_FILE,
      errors: [barrelError('effect', 'Layer')],
    },
    {
      name: 'Should_Report_When_BareEffectMixesPureAndIoNames',
      code: `import { Schema, Layer } from 'effect'
export const x = [Schema, Layer]`,
      filename: SCHEMA_FILE,
      errors: [barrelError('effect', 'Layer')],
    },
    {
      name: 'Should_Report_When_BareEffectNamespaceImportCannotBeProvenPure',
      code: `import * as E from 'effect'
export const x = E`,
      filename: SCHEMA_FILE,
      errors: [barrelError('effect', 'E')],
    },
    {
      name: 'Should_Report_When_AreaBarrelBindsANameOutsideThePureSet',
      code: `import { Base64, Yaml } from 'effect/encoding'
export const x = [Base64, Yaml]`,
      filename: SCHEMA_FILE,
      errors: [barrelError('effect/encoding', 'Yaml')],
    },
    {
      name: 'Should_Report_When_AreaModuleSubpathIsOutsideThePureSet',
      code: `import * as Yaml from 'effect/encoding/Yaml'
export const x = Yaml`,
      filename: SCHEMA_FILE,
      errors: [importError('effect/encoding/Yaml')],
    },
    {
      name: 'Should_Report_When_ValueReexportIsOutsideThePureSet',
      code: `export { x } from './y.js'`,
      filename: SCHEMA_FILE,
      errors: [reexportError('./y.js')],
    },
    {
      name: 'Should_Report_When_ExportAllIsOutsideThePureSet',
      code: `export * from './y.js'`,
      filename: SCHEMA_FILE,
      errors: [reexportError('./y.js')],
    },
    {
      name: 'Should_Report_When_DynamicImportOfNodeBuiltin',
      code: `const loaded = import('node:fs')
export const x = loaded`,
      filename: SCHEMA_FILE,
      errors: [dynamicImportError('node:fs')],
    },
    {
      name: 'Should_Report_When_AwaitDynamicImportOfNodeBuiltin',
      code: `const loaded = async () => await import('node:fs')
export const x = loaded`,
      filename: SCHEMA_FILE,
      errors: [dynamicImportError('node:fs')],
    },
    {
      name: 'Should_Report_When_DynamicImportOfRelativeNonSchemaModule',
      code: `const loaded = import('./helper.js')
export const x = loaded`,
      filename: SCHEMA_FILE,
      errors: [dynamicImportError('./helper.js')],
    },
    {
      name: 'Should_Report_When_DynamicImportSourceIsNotAStringLiteral',
      code: `const name = './helper.js'
const loaded = import(name)
export const x = loaded`,
      filename: SCHEMA_FILE,
      errors: [dynamicImportError('<dynamic>')],
    },
    {
      name: 'Should_Report_When_DynamicImportIsKeyedToANonPositiveGuard',
      code: `if (import.meta.vitest || true) {
  void import('node:fs')
}`,
      filename: SCHEMA_FILE,
      errors: [dynamicImportError('node:fs')],
    },
    {
      name: 'Should_Report_When_RequireOfNodeBuiltin',
      code: `const fs = require('node:fs')
export const x = fs`,
      filename: SCHEMA_FILE,
      errors: [requireError('node:fs')],
    },
    {
      name: 'Should_Report_When_RequireSourceIsNotAStringLiteral',
      code: `const name = 'node:fs'
const fs = require(name)
export const x = fs`,
      filename: SCHEMA_FILE,
      errors: [requireError('<dynamic>')],
    },
  ],
})

const plant = async (root: string, files: Readonly<Record<string, string>>): Promise<void> => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), text)
  }
}

const WORKSPACE = await mkdtemp(join(tmpdir(), 'schema-imports-workspace-'))
const OUTSIDE = await mkdtemp(join(tmpdir(), 'schema-imports-outside-'))

afterAll(async () => {
  await Promise.all([WORKSPACE, OUTSIDE].map((root) => rm(root, { recursive: true, force: true })))
})

await plant(WORKSPACE, {
  'pnpm-workspace.yaml': [
    '# flow sequence, quoted entries and a negation: pnpm reads all three',
    `packages: ["packages/*", 'tools/ledger', "!packages/legacy"]`,
    'catalog:',
    '  effect: ^4',
    '',
  ].join('\n'),
  'package.json': JSON.stringify({ name: 'acme-root', private: true }),
  'packages/app/package.json': JSON.stringify({ name: '@acme/app' }),
  'packages/domain/package.json': JSON.stringify({ name: '@acme/domain' }),
  'packages/legacy/package.json': JSON.stringify({ name: '@acme/legacy' }),
  'tools/ledger/package.json': JSON.stringify({ name: 'ledger' }),
  'tools/unlisted/package.json': JSON.stringify({ name: '@acme/unlisted' }),
})

const WORKSPACE_SCHEMA_FILE = join(WORKSPACE, 'packages/app/src/order.schema.ts')
const OUTSIDE_SCHEMA_FILE = join(OUTSIDE, 'src/order.schema.ts')

ruleTester.run('schema-file-imports-pure-modules-only in a pnpm workspace', schemaFileImportsPureModulesOnly, {
  valid: [
    {
      name: 'Should_Pass_When_ScopedWorkspacePackageSubpathIsImported',
      code: `import { Money } from '@acme/domain/money.schema'
export const x = Money`,
      filename: WORKSPACE_SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_UnscopedWorkspacePackageIsImported',
      code: `import { Entry } from 'ledger'
export const x = Entry`,
      filename: WORKSPACE_SCHEMA_FILE,
    },
    {
      name: 'Should_Pass_When_WorkspaceRootProjectIsImported',
      code: `import { Root } from 'acme-root'
export const x = Root`,
      filename: WORKSPACE_SCHEMA_FILE,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_NonPureThirdPartyPackageIsImportedInsideAWorkspace',
      code: `import { map } from 'lodash'
export const x = map`,
      filename: WORKSPACE_SCHEMA_FILE,
      errors: [importError('lodash')],
    },
    {
      name: 'Should_Report_When_NegatedPatternExcludesTheImportedPackage',
      code: `import { Old } from '@acme/legacy'
export const x = Old`,
      filename: WORKSPACE_SCHEMA_FILE,
      errors: [importError('@acme/legacy')],
    },
    {
      name: 'Should_Report_When_NoPatternSelectsTheImportedPackage',
      code: `import { Stray } from '@acme/unlisted'
export const x = Stray`,
      filename: WORKSPACE_SCHEMA_FILE,
      errors: [importError('@acme/unlisted')],
    },
    {
      name: 'Should_Report_When_WorkspacePackageNameIsImportedOutsideAnyWorkspace',
      code: `import { Money } from '@acme/domain'
export const x = Money`,
      filename: OUTSIDE_SCHEMA_FILE,
      errors: [importError('@acme/domain')],
    },
  ],
})
