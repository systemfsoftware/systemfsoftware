# @systemfsoftware/oxlint-config-dmmf

## 7.0.0-beta.8

### Minor Changes

- The shared lint presets and the workflow purity rule no longer limit how much a function branches, workflow files included.

  - `make-body-purity` allows `if`, `? :`, `&&`, `||`, `switch` and loops in a `Workflow.make` decision body. I/O imports and globals, module state, mutable locals and unresolved names are still refused, inside a branch as well. The `controlFlowBanned` message is removed.
  - `oxlint-config-dmmf` and `oxlint-config-recommended` no longer set oxlint's `complexity` rule, in `*.workflow.ts` or anywhere else under `src/`.
  - To keep a complexity limit, set `complexity` in your own config. A comment that switches `complexity` off no longer does anything and can be deleted.

## 7.0.0-beta.7

### Patch Changes

- `work-belongs-to-ports` now reports outside work and waiting only in files that use `Machine` from `@systemfsoftware/effect-machine`: promise wrappers, `fetch`, timers, waits, retries and timeouts pass in every other production file. `Effect.run*` is still refused in every production file, and test files, test folders and packages declaring a testing role stay exempt.

## 7.0.0-beta.6

### Patch Changes

- `work-belongs-to-ports` and `no-arbitrary-in-production` no longer report on files inside a `tests/` or `__fixtures__/` folder, and skip a package whose lint `settings` declare `role: 'test-library'` (a testing tool such as a simulation kernel, property engine or spec runner) or the existing `'vitest-runner'` under `'@systemfsoftware/oxlint-plugin-test-discipline'`. Both rules still report the same code in `src/` of a package with no declared testing role.

## 7.0.0-beta.5

### Patch Changes

- Move the test suites of the packages into private test packages under `test/`. Published exports and source files are unchanged; the packed manifest no longer declares a `test` script or test-only development dependencies.

## 7.0.0-beta.4

### Patch Changes

- Rebuilt against the updated shared TypeScript configuration inputs. No published API changes.

- Updated dependencies:
  - @systemfsoftware/oxlint-plugin-effect-platform@4.0.0-beta.0

## 7.0.0-beta.3

### Major Changes

- The strict workflow rules that earlier 9.0 betas removed are back, now for `@systemfsoftware/effect-machine`.

  - `Workflow.make` takes a command that is a schema class with fields. A plain struct or a union no longer compiles. When a command declares `Workflow.InstrumentationBrand`, each attribute key must be lowercase and dotted, such as `app.order.id`.
  - `make-file-location`, `workflow-file-make-presence`, `workflow-file-export-topology`, `damp-workflow-stem` and `decision-code-imports` return: one decision per `<stem>.workflow.ts`, named after its one export, importing decision code only. The presets apply them to `src/` and test files.
  - `make-body-purity` again allows one guard and then refuses `if`, `? :`, `&&`, `||`, loops and `switch` in a decision; use an exhaustive `Match`.
  - `oxlint-config-dmmf` and `oxlint-config-recommended` again set `complexity` to 1 in `*.workflow.ts` and 2 elsewhere under `src/`, and no longer turn off `schema-declaration-location`, `schema-file-exports-schemas-only` and `schema-file-imports-pure-modules-only`.

## 7.0.0-beta.2

### Minor Changes

- `Data.TaggedError`, `Data.TaggedEnum` and plain types with a `_tag` are now accepted. The preset takes `@systemfsoftware/oxlint-plugin-effect-schema` 7, which has no `ban-data-taggederror` or `no-manual-tag-member`. The command, decision and error of `Workflow.make` are still schemas.

## 7.0.0-beta.1

### Minor Changes

- Both presets no longer limit how much a function branches. They set oxlint's `complexity` rule to 2 for every function under `src/` outside test files, pure decisions included, so a decision with two `if`s was refused. To keep a limit, set `complexity` in your own config. If you set none, a comment that switches `complexity` off no longer does anything and can be deleted.

## 7.0.0-beta.0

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
  - @systemfsoftware/oxlint-plugin-dmmf-workflow@9.0.0-beta.0

## 6.0.4-beta.0

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- The Effect Schema rules now come from `@systemfsoftware/oxlint-plugin-effect-schema` 6.3, which is released from `systemfsoftware/effect-schema-law`. Its lint messages name the offending code and give a fix that compiles. Rule names, message IDs and options are unchanged.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.

- Updated dependencies:
  - @systemfsoftware/oxlint-config-rule-authoring@3.0.7-beta.0
  - @systemfsoftware/oxlint-plugin-dmmf-workflow@8.1.5-beta.0
  - @systemfsoftware/oxlint-plugin-effect-platform@3.0.4-beta.0
