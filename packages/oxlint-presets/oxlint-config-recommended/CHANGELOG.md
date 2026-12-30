# @systemfsoftware/oxlint-config-recommended

## 11.0.0-beta.11

### Minor Changes

- The shared lint presets and the workflow purity rule no longer limit how much a function branches, workflow files included.

  - `make-body-purity` allows `if`, `? :`, `&&`, `||`, `switch` and loops in a `Workflow.make` decision body. I/O imports and globals, module state, mutable locals and unresolved names are still refused, inside a branch as well. The `controlFlowBanned` message is removed.
  - `oxlint-config-dmmf` and `oxlint-config-recommended` no longer set oxlint's `complexity` rule, in `*.workflow.ts` or anywhere else under `src/`.
  - To keep a complexity limit, set `complexity` in your own config. A comment that switches `complexity` off no longer does anything and can be deleted.

## 11.0.0-beta.10

### Patch Changes

- `work-belongs-to-ports` now reports outside work and waiting only in files that use `Machine` from `@systemfsoftware/effect-machine`: promise wrappers, `fetch`, timers, waits, retries and timeouts pass in every other production file. `Effect.run*` is still refused in every production file, and test files, test folders and packages declaring a testing role stay exempt.

## 11.0.0-beta.9

### Major Changes

- `one-check-per-state` joins `configs.recommended` at `error`: in tests from `@systemfsoftware/vitest` it refuses a second yielded check in one statement list without a non-check yield between them. It also refuses a check inside a loop body or `forEach`/`map` callback with no non-check yield in that body, and the message points to one combined assertion or `it.each`. Tests from other runners and property or removed lanes stay untouched.

### Patch Changes

- `work-belongs-to-ports` and `no-arbitrary-in-production` no longer report on files inside a `tests/` or `__fixtures__/` folder, and skip a package whose lint `settings` declare `role: 'test-library'` (a testing tool such as a simulation kernel, property engine or spec runner) or the existing `'vitest-runner'` under `'@systemfsoftware/oxlint-plugin-test-discipline'`. Both rules still report the same code in `src/` of a package with no declared testing role.

## 11.0.0-beta.8

### Major Changes

- Add `no-undeclared-defect`, `no-forced-answer` and `no-lost-cause`. `no-undeclared-defect` refuses `Effect.die`, `Effect.orDie` and their siblings in Effect modules, and `throw` in a function that is or returns an Effect; the one defect path is `Failure.die` with a declared `Failure.Defect` class. `no-forced-answer` refuses `getOrThrow` and synchronous Schema codecs, naming the match/effect channel, `Formatter.formatJson`, or the effect codec replacement. `no-lost-cause` refuses catch, mapError and tapError callbacks that ignore their caught error, catches that answer with a constant, and `Effect.ignore`, `Effect.orElseSucceed` or unreported `Effect.option`; `catchTag` on one named error stays allowed. All three are on at error in the recommended preset and skip test files, fixtures and stories.

  `no-logging-in-catch` now also covers `tapError`, `tapCause` and `onError` and tells call sites to let the error travel so the top `ErrorReporter` writes it once.

  `no-die-on-service-option` is removed: `no-undeclared-defect` covers the same defect path in every module.

## 11.0.0-beta.7

### Major Changes

- `no-test-file-in-src` refuses a test in a package's source tree that is named for a lane (`integration`, `differential`, `trace`, `conformance`, `runner`, `e2e`) or whose runtime imports select an integration, differential, trace or conformance harness, whatever its filename. Type-only harness imports and plain unit tests with no lane word pass. Move a test needing a real service or the built package to the application's or test package's test folder and drive the public surface; otherwise drop the lane word.

  `tracing-test-requires-trace-suite` now allows span wire names alone in a plain unit test inside the source tree or an in-source `import.meta.vitest` block, so a pure OTLP-batch function is testable without a Tracer. Runtime telemetry imports, trace-spec, building a Tracer and mocking a telemetry module stay refused; outside the source tree wire names still demand a trace suite.

## 11.0.0-beta.6

### Patch Changes

- Move the test suites of the packages into private test packages under `test/`. Published exports and source files are unchanged; the packed manifest no longer declares a `test` script or test-only development dependencies.

## 11.0.0-beta.5

### Major Changes

- The `@systemfsoftware/oxlint-plugin-effect-platform` plugin now exports a `no-direct-node` rule that refuses code reaching Node directly through a static import, re-export, dynamic import, `require`, or `process.getBuiltinModule` (including `globalThis.process`, aliases, destructuring, and computed properties), as well as the global `crypto` members `subtle`, `randomUUID`, and `getRandomValues` (directly, through `globalThis`, aliases, or destructuring), `@noble/hashes`, `crypto-js`, `js-sha256`, `hash.js`, and the `@std/{encoding,fs,path,streams}` modules. Every message names the exact Effect replacement, and a platform file is allowed only when its repo-relative path is listed in the rule's `platformFiles` option. The plugin no longer exports `noNodeBuiltinImports`.

  The recommended preset enables `no-direct-node` on `src/` and `*.test.ts` files (fixtures excluded) and turns `effecttsgo/node-builtin-import` off because the plugin rule reports the same lines with the replacement. `nodeBuiltinAndServerStateImports` now carries the server-state ban only; use `serverStateImports` or keep `nodeBuiltinAndServerStateImports` when composing your own `no-restricted-imports` value.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/oxlint-plugin-effect-platform@4.0.0-beta.0

## 11.0.0-beta.4

### Major Changes

- The strict workflow rules that earlier 9.0 betas removed are back, now for `@systemfsoftware/effect-machine`.

  - `Workflow.make` takes a command that is a schema class with fields. A plain struct or a union no longer compiles. When a command declares `Workflow.InstrumentationBrand`, each attribute key must be lowercase and dotted, such as `app.order.id`.
  - `make-file-location`, `workflow-file-make-presence`, `workflow-file-export-topology`, `damp-workflow-stem` and `decision-code-imports` return: one decision per `<stem>.workflow.ts`, named after its one export, importing decision code only. The presets apply them to `src/` and test files.
  - `make-body-purity` again allows one guard and then refuses `if`, `? :`, `&&`, `||`, loops and `switch` in a decision; use an exhaustive `Match`.
  - `oxlint-config-dmmf` and `oxlint-config-recommended` again set `complexity` to 1 in `*.workflow.ts` and 2 elsewhere under `src/`, and no longer turn off `schema-declaration-location`, `schema-file-exports-schemas-only` and `schema-file-imports-pure-modules-only`.

## 11.0.0-beta.3

### Minor Changes

- `Data.TaggedError`, `Data.TaggedEnum` and plain types with a `_tag` are now accepted. The preset takes `@systemfsoftware/oxlint-plugin-effect-schema` 7, which has no `ban-data-taggederror` or `no-manual-tag-member`. The command, decision and error of `Workflow.make` are still schemas.

## 11.0.0-beta.2

### Minor Changes

- Both presets no longer limit how much a function branches. They set oxlint's `complexity` rule to 2 for every function under `src/` outside test files, pure decisions included, so a decision with two `if`s was refused. To keep a limit, set `complexity` in your own config. If you set none, a comment that switches `complexity` off no longer does anything and can be deleted.

## 11.0.0-beta.1

### Major Changes

- No rule here decides by a role in the filename any more. A schema or a `Workflow.make` decision may live in any module.

  - The decision rules now recognise `Workflow` from `@systemfsoftware/effect-machine`, and no longer recognise it from `@systemfsoftware/effect-cell-types`. Code still on `effect-cell-types` should stay on the previous major.
  - `make-body-purity` lets a decision construct a type from a relative import with `new X(...)` or `X.make(...)`, and reports any other use of that import. Calling a function imported from a `*.schema.ts` file used to pass and is now reported.
  - New: `machine-decide-names-every-case` reports a default case or an open matcher in the `on` handlers of `Machine.work` and `Machine.wait`, or in same-file code they call. `work-belongs-to-ports` reports outside work and waiting outside a `Machine.Service` layer, `Effect.run*`, and a direct `fetch` through a global object, an import, an alias or destructuring; a helper belongs to the layer only when private to it. `decision-answer-is-used` reports a decision whose answer is thrown away.
  - New: `machine-decide-names-every-case` also checks the `command` of `Machine.work`'s `decide`.
  - New: `machine-built-is-run` reports a `Machine.make` result that does not reach `Machine.run` in the same file and a machine discarded with `void`. `no-layer-any` reports `Layer.Any` and `Layer.Layer<any>`, including aliases, renamed imports and import types.
  - `oxlint-config-dmmf` and `oxlint-config-recommended` apply the decision and machine rules to every file of a package. They used to apply only under `src/` and in tests, so `bin/`, `lib/` and `examples/` were not checked. A cast, `any` or non-null assertion is now refused outside `src/` and test files as well; `as const` stays legal.
  - Removed from `oxlint-plugin-dmmf-workflow`: `make-file-location`, `workflow-file-export-topology`, `workflow-file-make-presence`, `damp-workflow-stem`, `decision-code-imports`, and the complexity limit for `*.workflow.ts`.
  - Removed from `oxlint-plugin-cell-architecture`: `cell-file-exports-cell-only`, `handle-definition-stays-private`, `handle-exports-guard`, `kind-file-construction`, `kind-file-declares-no-service`, `kind-file-holds-no-module-state`, `kind-record-minted-by-kind`, `kind-typeid-by-symbol-for` and `sandwich-shell-is-straight-line`.
  - `oxlint-config-dmmf` turns off `schema-declaration-location`, `schema-file-exports-schemas-only` and `schema-file-imports-pure-modules-only`.

  Delete any setting or disable comment that names a removed rule.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/oxlint-config-cell-architecture@8.0.0-beta.0
  - @systemfsoftware/oxlint-config-dmmf@7.0.0-beta.0

## 11.0.0-beta.0

### Major Changes

- Enable `effecttsgo/new-schema-class`, `effecttsgo/deterministic-keys`, and `effecttsgo/async-function` at `error` in `libraryRules` and `entryRules`. Construct Effect Schema classes with `.make`, name Effect service and error keys by their module path, and replace `async` functions with Effect programs or explicit Promise chains; a repository that still uses a Schema class constructor, a non-deterministic key, or an async function now fails lint.

- The `test-file-outside-tests-dir` rule is removed and must be deleted from any configuration that names it.

### Minor Changes

- The recommended config exports `libraryRules` and `entryRules`, the rule sets it applies to `**/src/**` and to tests, test types and examples, so a consumer can apply them to folders its own layout names, such as a stack's `host/` or `scripts/`.

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.

- Keeps `effecttsgo/prefer-effect-number` and `effecttsgo/no-static-layer-on-service` off, so upgrading `@effect/tsgo` does not turn them on before the code is ready for them.

- Updated dependencies:
  - @systemfsoftware/oxlint-config-cell-architecture@7.0.4-beta.0
  - @systemfsoftware/oxlint-config-dmmf@6.0.4-beta.0
  - @systemfsoftware/oxlint-config-rule-authoring@3.0.7-beta.0
  - @systemfsoftware/oxlint-plugin-effect-platform@3.0.4-beta.0
  - @systemfsoftware/oxlint-plugin-test-discipline@11.0.0-beta.0
