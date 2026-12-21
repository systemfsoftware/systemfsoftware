---
title: Metrics-Only Cell Tracing - Plan
type: feat
date: 2026-12-20
topic: metrics-only-cell-tracing
artifact_contract: ce-unified-plan/v1
product_contract_source: direct-request
execution: code
---

# Metrics-Only Cell Tracing - Plan

## Goal Capsule

- **Objective:** Let operators keep the duration histogram for `Sandwich.named` and `Sandwich.writer` cells while suppressing cell-created spans and keeping ambient trace context untouched.
- **Scope:** Add the tracing option to the public cell options, keep `'full'` as the default, update the docs/API report/changeset, and cover the behavior with type assertions and property tests.
- **Stop condition:** The package builds, typechecks, lints, passes its coverage-gated tests, and its type tests pass with both tracing modes exercised.

## Product Contract

### Requirements

- R1. `Sandwich.named` and `Sandwich.writer` accept `{ tracing: 'full' | 'metrics-only' }` in their existing options argument. `'full'` remains the default.
- R2. `'full'` emits the existing parent, `<name>.read`, and `<name>.write` spans and their cell-owned attributes.
- R3. `'metrics-only'` emits none of those cell-created spans and writes no cell-owned annotations (`cell.name`, stacktrace, command/outcome fields, or rejection outcome) onto an enclosing ambient span. Ambient trace context remains usable by read, write, and handlers.
- R4. Duration histograms are recorded in both modes with the same name, buckets, and `result_class` labels (`success`, `failure`, `infrastructure`). Decisions, results, failures, and writer behavior are unchanged.
- R5. `NamedCellOptions` keeps one options object. `boundaries` becomes optional and resolves to `DEFAULT_DURATION_BOUNDARIES` when omitted; `tracing` also resolves to `'full'` when omitted. This deliberate widening lets callers pass `{ tracing: 'metrics-only' }` without repeating bucket boundaries, while `{ boundaries }` and empty options remain valid. The API report, README, changeset, and type assertions document it.
- R6. Existing invalid operation-name, boundary, handler-completeness, and lineage rules remain unchanged.

### Key Decisions

- **Optional boundaries are part of this feature.** The alternative (keeping `boundaries` required whenever options are passed) would make a tracing-only options value impossible; a union of two option shapes would preserve rejecting `{}` but adds a second public shape for no user-visible gain. The single options object with documented defaults is the smaller API.
- **Metrics-only suppresses cell annotations as well as spans.** A span-less cell must not write its identity, command, outcome, or rejection attributes onto whichever ambient span happens to be active. One `annotateCell` guard gates all cell-owned annotations; handler-owned work keeps the ambient context.
- **Histogram and decision paths are untouched.** Only span emission and cell-owned annotation are conditioned on the tracing mode; duration recording, settle classification, schema decoding/encoding, and handler dispatch remain common.

### Change Surface

- `packages/effect-cell-types/src/Sandwich.ts`: `NamedCellTracing`, optional `NamedCellOptions` fields, `withCellSpan`, `annotateCell`, tracing threading through named/writer shells, README/API/changeset-facing behavior, and covering property tests. The inline test error fixture gains its required `message` getter/check to satisfy the repository's tagged-error lint rule.
- `packages/effect-cell-types/README.md`: document both modes and the existing default-to-full behavior.
- `packages/effect-cell-types/etc/effect-cell-types.api.md`: export `NamedCellTracing` and the optional options fields.
- `.changeset/cool-melons-whisper.md`: minor release intent describing the tracing mode, exports, and optional boundaries.
- `packages/effect-cell-types/test-types/sandwich-tracing.tst.ts`: type assertions for named and writer options and cells.

### Verification

- `pnpm --filter @systemfsoftware/effect-cell-types typecheck`
- `pnpm --filter @systemfsoftware/effect-cell-types lint`
- `pnpm --filter @systemfsoftware/effect-cell-types test`
- `pnpm --filter @systemfsoftware/effect-cell-types build`
- `pnpm --filter @systemfsoftware/effect-cell-types test:types`

Properties cover default and explicit full tracing (including cell attributes on the parent span), metrics-only named and writer results, failure propagation and `infrastructure` classes, successful histogram classes, and ambient context with no leaked cell attributes.
