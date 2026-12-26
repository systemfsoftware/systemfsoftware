# @systemfsoftware/oxlint-plugin-test-discipline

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
