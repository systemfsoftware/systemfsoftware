# @systemfsoftware/oxlint-plugin-effect-platform

## 4.0.0-beta.3

### Patch Changes

- The published declaration file is now `dist/index.d.ts`, written by `@systemfsoftware/api-extractor`.

## 4.0.0-beta.2

### Patch Changes

- The plugins no longer depend on Effect at runtime: the `effect` peer dependency is gone, each rule declares a plain JSON Schema literal with `meta.defaultOptions`, and the built plugins load without `effect` in their dependency graph. Rule findings are unchanged. Schema validation is stricter in two places: `null` is no longer accepted for an optional option, and optionless rules refuse non-object options instead of skipping validation.

## 4.0.0-beta.1

### Major Changes

- Add `no-undeclared-defect`, `no-forced-answer` and `no-lost-cause`. `no-undeclared-defect` refuses `Effect.die`, `Effect.orDie` and their siblings in Effect modules, and `throw` in a function that is or returns an Effect; the one defect path is `Failure.die` with a declared `Failure.Defect` class. `no-forced-answer` refuses `getOrThrow` and synchronous Schema codecs, naming the match/effect channel, `Formatter.formatJson`, or the effect codec replacement. `no-lost-cause` refuses catch, mapError and tapError callbacks that ignore their caught error, catches that answer with a constant, and `Effect.ignore`, `Effect.orElseSucceed` or unreported `Effect.option`; `catchTag` on one named error stays allowed. All three are on at error in the recommended preset and skip test files, fixtures and stories.

  `no-logging-in-catch` now also covers `tapError`, `tapCause` and `onError` and tells call sites to let the error travel so the top `ErrorReporter` writes it once.

  `no-die-on-service-option` is removed: `no-undeclared-defect` covers the same defect path in every module.

## 4.0.0-beta.0

### Major Changes

- The `@systemfsoftware/oxlint-plugin-effect-platform` plugin now exports a `no-direct-node` rule that refuses code reaching Node directly through a static import, re-export, dynamic import, `require`, or `process.getBuiltinModule` (including `globalThis.process`, aliases, destructuring, and computed properties), as well as the global `crypto` members `subtle`, `randomUUID`, and `getRandomValues` (directly, through `globalThis`, aliases, or destructuring), `@noble/hashes`, `crypto-js`, `js-sha256`, `hash.js`, and the `@std/{encoding,fs,path,streams}` modules. Every message names the exact Effect replacement, and a platform file is allowed only when its repo-relative path is listed in the rule's `platformFiles` option. The plugin no longer exports `noNodeBuiltinImports`.

  The recommended preset enables `no-direct-node` on `src/` and `*.test.ts` files (fixtures excluded) and turns `effecttsgo/node-builtin-import` off because the plugin rule reports the same lines with the replacement. `nodeBuiltinAndServerStateImports` now carries the server-state ban only; use `serverStateImports` or keep `nodeBuiltinAndServerStateImports` when composing your own `no-restricted-imports` value.

## 3.0.4-beta.1

### Patch Changes

- No change from the previous version. A change to decisions was undone before it was published.

## 3.0.4-beta.0

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- The recommended config no longer registers the removed `packages/schema/effect-schema-law/src/recursion-laws.ts` path as a time-source port after the package moved to `systemfsoftware/effect-schema-law`.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.
