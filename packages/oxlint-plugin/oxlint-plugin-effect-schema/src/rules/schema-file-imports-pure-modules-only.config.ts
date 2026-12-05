import {
  EFFECT_ROOT_PURE_NAMES,
  effectModulePath,
  isRelativeSchemaSpecifier,
} from '@systemfsoftware/oxlint-import-origin'

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const PURE_IMPORT_EXPECTED =
  "a *.schema.ts file to import only the pure modules R6 names: the audited pure `effect/*` facades, `effect/Effect` for a fallible codec getter, Effect's schema family (Schema, SchemaAST, SchemaGetter, SchemaTransformation, SchemaIssue, SchemaParser), the `effect/encoding` codecs (Base64, Base64Url, Hex, EncodingError), the `effect/Arbitrary` module a `toCodecArbitrary` hook derives from, the two `effect/Runtime` error markers an error class sets on itself (`Runtime.errorExitCode`, `Runtime.errorReported`, through `import { Runtime } from 'effect'`, `import * as Runtime from 'effect/Runtime'` or named imports of those markers), another relative *.schema.js / *.schema.ts file, an @systemfsoftware/* package, or a package of the pnpm workspace that encloses the file. An `effect` or `effect/<area>` barrel import is allowed only when every imported name is one of those modules." as const

export const PURE_IMPORT_ACTUAL =
  'a value import from {{source}}, which is outside the schema file\u2019s pure set' as const

export const RUNTIME_USE_ACTUAL =
  '{{use}}, which is outside the two `effect/Runtime` error markers a schema file may use (errorExitCode, errorReported)' as const

export const BARREL_ACTUAL = 'a value import from {{source}} whose names ({{names}}) are not all pure' as const

export const PURE_IMPORT_FIX =
  'delete the import and take the dependency as data, make it type-only when only its types are used, or move the code that needs it to a module whose home is not a schema file; a schema file declares a pure type and the operations over it' as const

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
      "A *.schema.ts file imports only the pure modules R6 names: the audited pure effect facades, the schema family, effect/Effect, the arbitrary module a toCodecArbitrary hook derives from, the two effect/Runtime error markers (errorExitCode and errorReported, reached as members of a Runtime binding from the root effect import or an effect/Runtime namespace import, or as named imports from effect/Runtime; any other value use of the binding is refused, while a use in a type position is erased and ignored), another relative schema file, @systemfsoftware/* packages, and the packages of the pnpm workspace that encloses the file — the projects its pnpm-workspace.yaml `packages` patterns select, read with pnpm's own workspace reader. Any other value import — a Node builtin, a relative non-schema module, another third-party package — is refused. A bare `effect` import is allowed only when every imported name is a pure root name, a schema-family name, or `Effect`. Type-only imports are ignored. A dynamic `import()`, `require()` or `import X = require()` is judged by the same allowlist, except that a dynamic `import()` or `require()` of an `effect` barrel is refused because its names cannot be read from the call, and one whose source is not a string literal is refused as unprovable; a dynamic call inside an `import.meta.vitest` block is ignored. A re-export from a source outside the pure set is reported here as well as by schema-file-exports-schemas-only, which refuses every re-export from a schema file.",
  },
  schema: [],
  messages: {
    nonPureImport: MESSAGE,
  },
} as const
