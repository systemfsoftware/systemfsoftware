# @systemfsoftware/oxlint-plugin-test-discipline

## 11.0.0-beta.14

### Patch Changes

- The published declaration file is now `dist/index.d.ts`, written by `@systemfsoftware/api-extractor`.

## 11.0.0-beta.13

### Patch Changes

- Point the published `no-inline-suppression` bin at `./dist/no-inline-suppression.mjs` and add repeatable `--exclude <prefix>` filtering with exit code 2 on unknown flags, missing `--exclude` arguments, or an empty file set after exclusions.

## 11.0.0-beta.12

### Patch Changes

- The plugins no longer depend on Effect at runtime: the `effect` peer dependency is gone, each rule declares a plain JSON Schema literal with `meta.defaultOptions`, and the built plugins load without `effect` in their dependency graph. Rule findings are unchanged. Schema validation is stricter in two places: `null` is no longer accepted for an optional option, and optionless rules refuse non-object options instead of skipping validation.

## 11.0.0-beta.11

### Major Changes

- `one-check-per-state` joins `configs.recommended` at `error`: in tests from `@systemfsoftware/vitest` it refuses a second yielded check in one statement list without a non-check yield between them. It also refuses a check inside a loop body or `forEach`/`map` callback with no non-check yield in that body, and the message points to one combined assertion or `it.each`. Tests from other runners and property or removed lanes stay untouched.

### Patch Changes

- `work-belongs-to-ports` and `no-arbitrary-in-production` no longer report on files inside a `tests/` or `__fixtures__/` folder, and skip a package whose lint `settings` declare `role: 'test-library'` (a testing tool such as a simulation kernel, property engine or spec runner) or the existing `'vitest-runner'` under `'@systemfsoftware/oxlint-plugin-test-discipline'`. Both rules still report the same code in `src/` of a package with no declared testing role.

## 11.0.0-beta.10

### Major Changes

- `no-test-file-in-src` refuses a test in a package's source tree that is named for a lane (`integration`, `differential`, `trace`, `conformance`, `runner`, `e2e`) or whose runtime imports select an integration, differential, trace or conformance harness, whatever its filename. Type-only harness imports and plain unit tests with no lane word pass. Move a test needing a real service or the built package to the application's or test package's test folder and drive the public surface; otherwise drop the lane word.

  `tracing-test-requires-trace-suite` now allows span wire names alone in a plain unit test inside the source tree or an in-source `import.meta.vitest` block, so a pure OTLP-batch function is testable without a Tracer. Runtime telemetry imports, trace-spec, building a Tracer and mocking a telemetry module stay refused; outside the source tree wire names still demand a trace suite.

## 11.0.0-beta.9

### Patch Changes

- When `oxc-parser` could not start, `workflow-property-subject` reported correct workflow properties as untraceable. Lint now stops once with the parser's original message and says to install the `@effect/tsgo` and `oxlint` versions that `@systemfsoftware/oxlint-config-recommended` lists as peer dependencies.

## 11.0.0-beta.8

### Major Changes

- Remove `tests-dir-helpers-in-fixtures`, `in-source-test-prop-only` and `unit-test-home`. Add `no-test-folder-in-library`: a file under a `tests/`, `test/` or `__fixtures__/` folder outside the application folders named by the required `applications` option is refused, judged from the path relative to the working directory; `test/` under `src/` stays legal. `no-test-file-in-src` accepts a plain unit test `<stem>.test.ts` inside a sanctioned test directory. `prop-fixture-schema-origin` judges each element of an `it.prop` `of` draw, refusing an element built in the call, declared in the test file, or imported from a test path, while accepting a schema imported from package source or straight from a package. Rule messages that sent a test to `tests/` now name an application folder.

## 11.0.0-beta.7

### Patch Changes

- Rebuilt against the updated shared TypeScript configuration inputs. No published API changes.

## 11.0.0-beta.6

### Minor Changes

- Add six opt-in rules: `unit-test-home`, `unit-test-no-io`, `properties-only-for-workflows`, `no-product-fakes`, `workerd-feature-live` and `no-integration-test-in-library`. They are registered on the plugin but are not enabled in `configs.recommended`; consumers enable them explicitly. `unit-test-no-io` takes an `extraIoModules` option for additional packages that perform I/O in the repository that enables it. `no-integration-test-in-library` requires an `applications` option listing the application folders relative to the working directory the linter runs in; a judged integration test outside them is refused. `workerd-feature-live` requires a `lane` option naming the folder that holds its lane.

## 11.0.0-beta.5

### Major Changes

- New rule `workflow-property-draws-command`, on in `recommended`: an `it.prop` whose subject is a workflow must draw exactly the class that workflow declares as its `command`. A struct, literal set, check or other schema written in the test is reported, and so is a second drawn value. Draw `of: [Command]`, and put a constraint every command obeys on the command schema in the source.

## 11.0.0-beta.4

### Major Changes

- New rule `no-throw-in-property`, on in the recommended set. It reports `getOrThrow`, `getOrThrowWith` and `throw` in the code a property runs: an `it.prop` or `it.effect.prop` callback in any file, and every function in a `*.property.test.*` file. A property should answer false when its law does not hold, and a throw reports a crash instead.

  To move a test over, replace `isDone(Result.getOrThrow(decide(input)))` with `Result.match(decide(input), { onFailure: () => false, onSuccess: isDone })`. A fixture built once as the file loads may still throw.

## 11.0.0-beta.3

### Minor Changes

- `workflow-property-subject` accepts the `decide` of a workflow imported from a `*.workflow.ts` module, as in `subject: settle.decide`. A decision made with `@systemfsoftware/effect-machine` is an object, so its property tests could not pass this rule. A `decide` that belongs to a value from any other file is still reported.

## 11.0.0-beta.2

### Patch Changes

- No change from the previous version. A change to decisions was undone before it was published.

## 11.0.0-beta.1

### Patch Changes

- `tests-dir-helpers-in-fixtures` no longer tells you to name a helper `*.schema.ts` or `<stem>.workflow.ts`. It only asks you to move it under `tests/__fixtures__/`.

## 11.0.0-beta.0

### Major Changes

- The `test-file-outside-tests-dir` rule is removed and must be deleted from any configuration that names it.

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.
