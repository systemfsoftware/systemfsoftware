# @systemfsoftware/tsdown-config

## 0.3.0-beta.0

### Minor Changes

- Add `staged-declarations`, which builds raw declarations to `temp/declarations` for `@systemfsoftware/api-extractor` to read.

## 0.2.5-beta.3

### Patch Changes

- Move the test suites of the packages into private test packages under `test/`. Published exports and source files are unchanged; the packed manifest no longer declares a `test` script or test-only development dependencies.

## 0.2.5-beta.2

### Patch Changes

- Rebuilt against the updated shared TypeScript configuration inputs. No published API changes.

## 0.2.5-beta.1

### Patch Changes

- No change from the previous version. A change to decisions was undone before it was published.

## 0.2.5-beta.0

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- Resolve `@systemfsoftware/vitest-config` from its published package in `systemfsoftware/testing`. No API change.
