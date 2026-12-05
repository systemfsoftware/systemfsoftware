import {
  EFFECT_ROOT_PURE_NAMES,
  effectModulePath,
  isRelativeSchemaSpecifier,
} from '@systemfsoftware/oxlint-import-origin'

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const PURE_IMPORT_EXPECTED =
  'a *.schema.ts file to value-import only pure modules: the pure `effect/*` facades, `effect/Effect`, the schema family, `effect/encoding`, `effect/Arbitrary`, `Runtime.errorExitCode` and `Runtime.errorReported`, another *.schema file, an @systemfsoftware/* package, or a package of the enclosing pnpm workspace; an `effect` barrel only when every imported name is one of these; a dynamic `import()` or `require` only of a string literal naming one of these' as const

export const PURE_IMPORT_ACTUAL =
  'a value import from {{source}}, which is outside the schema file\u2019s pure set' as const

export const RUNTIME_USE_ACTUAL =
  '{{use}}; a schema file may use only `Runtime.errorExitCode` and `Runtime.errorReported`' as const

export const BARREL_ACTUAL = 'a value import from {{source}} whose names ({{names}}) are not all pure' as const

export const PURE_IMPORT_FIX =
  'delete the import, make it type-only, or move the code that needs it out of the schema file' as const

export const ALLOWED_EFFECT_MODULES: ReadonlySet<string> = new Set([
  ...EFFECT_ROOT_PURE_NAMES,
  'Effect',
  'Arbitrary',
  'SchemaAST',
  'SchemaGetter',
  'SchemaTransformation',
  'SchemaIssue',
  'SchemaParser',
  'encoding/Base64',
  'encoding/Base64Url',
  'encoding/Hex',
  'encoding/EncodingError',
])

export const RUNTIME_MODULE = 'effect/Runtime' as const

export const RUNTIME_ROOT_NAME = 'Runtime' as const

export const RUNTIME_ERROR_MARKERS: ReadonlySet<string> = new Set(['errorExitCode', 'errorReported'])

export const isAllowedEffectModule = (source: string, importedName: string | null): boolean =>
  ALLOWED_EFFECT_MODULES.has(effectModulePath(source, importedName) ?? '')

export const isAllowedImportSource = (source: string): boolean =>
  source === 'effect' ||
  isAllowedEffectModule(source, null) ||
  source.startsWith('@systemfsoftware/') ||
  isRelativeSchemaSpecifier(source)

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A *.schema.ts file value-imports only pure modules: the pure effect facades, effect/Effect, the schema family, effect/encoding, effect/Arbitrary, Runtime.errorExitCode and Runtime.errorReported, other schema files, @systemfsoftware/* packages and packages of the enclosing pnpm workspace. Type-only imports and type positions are ignored; dynamic import(), require(), import = require() and re-exports are judged too.',
  },
  schema: [],
  messages: {
    nonPureImport: MESSAGE,
  },
} as const
