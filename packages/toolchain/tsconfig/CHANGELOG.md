# @systemfsoftware/tsconfig

## 2.4.0-beta.2

### Patch Changes

- Move the test suites of the packages into private test packages under `test/`. Published exports and source files are unchanged; the packed manifest no longer declares a `test` script or test-only development dependencies.

## 2.4.0-beta.1

### Minor Changes

- `@systemfsoftware/tsconfig/no-node` is a new opt-in compiler preset. It sets `types: []` and declares Node globals and builtin modules with the Effect replacement in the diagnostic, so `process.getBuiltinModule`, `globalThis.process.getBuiltinModule`, `require('node:...')`, and common named or default imports from Node modules fail with the fix in the error text. Do not combine it with Node's types (`@systemfsoftware/tsconfig/node` or `types: ["node"]`).

## 2.4.0-beta.0

### Minor Changes

- No change from the previous version. A change to decisions was undone before it was published.

## 2.3.3-beta.0

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.
