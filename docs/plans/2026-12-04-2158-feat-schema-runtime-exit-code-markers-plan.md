---
title: Schema files reach Runtime's error markers - Plan
type: feat
date: 2026-12-04
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Schema files reach Runtime's error markers - Plan

## Goal Capsule

- Objective: an author can declare a `Schema.TaggedError` in a `*.schema.ts` file that sets the process exit code (or suppresses the runtime's error log) for that failure, and lint passes, while a schema file still cannot reach Effect's run or teardown machinery.
- Means: name-level admission of `Runtime.errorExitCode` and `Runtime.errorReported` inside `schema-file-imports-pure-modules-only` (KTD1, KTD2).
- Authority: Product Contract requirements win on behaviour; KTDs win on mechanism; units override neither.
- Execution profile: one PR, `packages/oxlint-plugin/oxlint-plugin-effect-schema` only, with a changeset.
- Stop conditions: stop if the oxlint JS plugin API cannot resolve a binding's references in a schema file (KTD2 depends on `context.sourceCode.getDeclaredVariables` or `getScope`), and report it instead of falling back to admitting the whole module.
- Finish and ship: the executing agent implements, verifies with the package's scoped tests and `pnpm check:local`, and opens the PR.

## Product Contract

### Summary

`schema-file-imports-pure-modules-only` admits the two error markers Effect's `Runtime` module exports for error classes, `errorExitCode` and `errorReported`, and nothing else from `Runtime`. A schema file may reach them through `import { Runtime } from 'effect'`, `import * as Runtime from 'effect/Runtime'`, or a named import from `effect/Runtime`, provided every use is one of the two markers.

### Problem Frame

A `Schema.TaggedError` belongs in a `*.schema.ts` file. Effect maps a failure to a process exit code through a readonly property keyed by `Runtime.errorExitCode` on the error (`repos/effect/packages/effect/src/Runtime.ts`, `errorExitCode` and its example using `import { Data, Runtime } from "effect"`). The rule refuses every value import of `Runtime`, so today an author must either drop the exit code or move the error out of its schema file. `Runtime` is refused as a whole because it also carries `makeRunMain` and `defaultTeardown`, which a schema file must not reach (`packages/oxlint-plugin/import-origin/src/PuritySources.ts`, `IO_SOURCES` and `EFFECT_ROOT_IO_NAMES`).

### Key Decisions

- Admit only Runtime's error markers, never the module. (session-settled: user-approved — chosen over adding `Runtime` to `ALLOWED_EFFECT_MODULES`: the module also carries run and teardown entry points a schema file must not reach.) Governs R1, R3.

### Requirements

**Admitted markers**

- R1. A schema file that uses only `errorExitCode` and `errorReported` from Effect's `Runtime` gets no report from this rule.
- R2. Every import shape that can name the markers is accepted: a namespace binding from `import { Runtime } from 'effect'` or `import * as Runtime from 'effect/Runtime'`, alone or beside other pure names in one `effect` import, and named specifiers `import { errorExitCode, errorReported } from 'effect/Runtime'`.

**Still refused**

- R3. Any other use of `Runtime` in a schema file is reported: another member (`makeRunMain`, `defaultTeardown`, `InterruptExitCode`, `getErrorExitCode`, `getErrorReported`), the binding used as a value (passed, spread, destructured, computed-accessed), another named specifier from `effect/Runtime`, and a dynamic `import()`, `require` or re-export of `effect/Runtime`. An `import R = require('effect/Runtime')` binding is judged like a namespace binding (KTD2). A use in a type position (`typeof Runtime.errorExitCode`) is erased at compile time and is not reported. A dynamic `import()` or `require` of the `effect` barrel is also reported, since it cannot be judged by imported name.
- R4. A report names the offending use and states the two admitted markers, so the author can fix it without reading the rule's source.

### Scope Boundaries

- `effect/Runtime` stays an IO module in `PuritySources.ts`; the dmmf-workflow decision-code rules keep refusing it. Decision bodies have no need for exit-code markers.
- The `getErrorExitCode`/`getErrorReported` readers stay refused: they read an error at the shell, which is not a schema file's job.
- No new rule and no rule option: the admission is fixed in the rule.

## Planning Contract

### Key Technical Decisions

- KTD1. **The admitted set is one exported constant in the rule's config.** A `ReadonlySet` of `errorExitCode` and `errorReported` lives in `schema-file-imports-pure-modules-only.config.ts` next to `ALLOWED_EFFECT_MODULES`, and the expected-message text lists it. `InterruptExitCode` is excluded because it is a `Context.Service` supplied when interrupting a fiber, not a property an error carries. Instantiates the Key Decision; governs R1, R3.
- KTD2. **A namespace binding is judged by its references.** For a `Runtime` binding (root `effect` specifier or `effect/Runtime` namespace import), the rule resolves the binding's references with `context.sourceCode.getDeclaredVariables` on the specifier. Every reference must be the object of a non-computed member expression whose property is in the KTD1 set. A reference in a type position (`typeof Runtime.x`, a qualified type name) is erased at compile time and is not reported, except the right side of `import x = Runtime.y`, which aliases a value. Any other reference reports at that use. A binding with no references is reported at its specifier, as the rule reports an unused impure name from the same barrel; an `effect/Runtime` import with no specifiers still goes through `reportSource`. Governs R2, R3.
- KTD3. **Named specifiers from `effect/Runtime` are judged by imported name.** `effect/Runtime` is not an area barrel (`isAreaBarrelPath` rejects an upper-case first segment), so it reaches `reportSource` today. The rule adds a branch for that exact source: each value specifier's imported name must be in the KTD1 set, a namespace specifier goes to KTD2, and a default specifier is reported. Governs R2, R3.
- KTD4. **Reports reuse the `nonPureImport` message.** The `actual` text names the use (for example `` a use of `Runtime.makeRunMain` ``, or a named specifier outside the markers), and `PURE_IMPORT_EXPECTED` adds the two markers to the list of what a schema file may import. No new message id, so consumers' suppression lists and snapshots keep their key. Governs R4.
- KTD5. **Dynamic, require and re-export forms stay refused; `import R = require('effect/Runtime')` is judged like a namespace binding (KTD2); a dynamic `import()` or `require` of the bare `effect` barrel is refused, since its names cannot be read from the call.** `import('effect/Runtime')`, `require('effect/Runtime')` and `export … from 'effect/Runtime'` keep going through `reportSource`, which refuses them, because the rule cannot prove which members they reach. Governs R3.

### Assumptions

- `errorReported` is admitted with `errorExitCode` because it is the other marker an error class sets on itself; drop it from KTD1 if the owner wants exit codes only.
- A readonly `[Runtime.errorExitCode]` field on a `Schema.TaggedError` is data, so it satisfies the schema-classes rule (pack: schema-modelling, schema-classes-hold-data-only.md). `no-manual-tag-property.ts` skips computed keys, and `schema-declaration-location.ts` classifies a class field's initializer, where a literal such as `= 2` classifies as opaque and passes.

## Implementation Units

### U1. Admit the markers in schema-file-imports-pure-modules-only

- **Goal:** the rule accepts the two markers through every shape R2 names and refuses every use R3 names.
- **Requirements:** R1, R2, R3, R4; KTD1 through KTD5.
- **Dependencies:** none.
- **Files:**
  - `packages/oxlint-plugin/oxlint-plugin-effect-schema/src/rules/schema-file-imports-pure-modules-only.config.ts`
  - `packages/oxlint-plugin/oxlint-plugin-effect-schema/src/rules/schema-file-imports-pure-modules-only.ts`
  - `packages/oxlint-plugin/oxlint-plugin-effect-schema/src/rules/__tests__/schema-file-imports-pure-modules-only.test.ts`
- **Approach:**
  1. Add the KTD1 set and the `Runtime`-module constants to the config, and update `PURE_IMPORT_EXPECTED` and `meta.docs.description` to name the markers.
  2. In `reportEffectBarrel`, treat a root `Runtime` specifier as a KTD2 binding instead of pushing it to `impure`, and keep the existing report for the remaining impure names.
  3. In `ImportDeclaration`, route source `effect/Runtime` to the KTD3 branch before `reportSource`.
  4. Add the KTD2 reference check as one helper that both paths call.
- **Patterns to follow:** scope access in `tagged-error-requires-message.ts`; the existing `importedNameOf` and `specifierIsTypeOnly` helpers; config-held message text with `{{…}}` replacement.
- **Execution note:** add the valid cases first and see them fail against the unmodified rule; that run is the red half of the OPS-5 proof.
- **Test scenarios** (RuleTester cases in the existing test file; this seam sees the rule's verdict on real parsed source and misses nothing the CLI would add, since the rule is pure over the AST):
  - Valid: a `*.schema.ts` file with `import { Runtime, Schema } from 'effect'` and a TaggedError class with `readonly [Runtime.errorExitCode] = 2`.
  - Valid: `import * as Runtime from 'effect/Runtime'` with `[Runtime.errorExitCode]` and `[Runtime.errorReported]` fields.
  - Valid: `import { errorExitCode, errorReported } from 'effect/Runtime'` used as `[errorExitCode]` and `[errorReported]`.
  - Invalid: `import { Runtime } from 'effect'` or `import * as R from 'effect/Runtime'` with no references, reported at the specifier.
  - Invalid: `import 'effect/Runtime'` and `import {} from 'effect/Runtime'` still reported.
  - Valid: a non-schema file (`foo.ts`) that calls `Runtime.makeRunMain`, which the rule never judges.
  - Invalid: `Runtime.makeRunMain(f)` in a schema file after a root `Runtime` import, reported at the reference and naming `Runtime.makeRunMain`.
  - Invalid: `Runtime.defaultTeardown` and `Runtime.getErrorReported(e)` each reported.
  - Invalid: `Runtime.InterruptExitCode` and `Runtime.getErrorExitCode(e)` each reported.
  - Invalid: `const R = Runtime`, `f(Runtime)`, `{ ...Runtime }` and `const { makeRunMain } = Runtime` each reported as a value use of the binding.
  - Invalid: `Runtime['errorExitCode']` (computed access) reported.
  - Invalid: `import { makeRunMain } from 'effect/Runtime'` reported; `import { errorExitCode, makeRunMain } from 'effect/Runtime'` reports only `makeRunMain`.
  - Invalid: `import Runtime from 'effect/Runtime'` (default specifier) reported.
  - Invalid: `import('effect/Runtime')`, `require('effect/Runtime')`, `export { errorExitCode } from 'effect/Runtime'` and `export * from 'effect/Runtime'` still reported.
  - Invalid: `import { Runtime, Effect, Layer } from 'effect'` still reports `Layer` in the barrel message.
  - Unchanged: every existing case in the file still passes.
- **Verification:** the new valid cases fail before the rule change and pass after it; every invalid case reports the expected message data.

### U2. Document the admission and ship its intent

- **Goal:** consumers learn from the README and the changelog that schema files may set exit codes.
- **Requirements:** R1, R4.
- **Dependencies:** U1.
- **Files:**
  - `packages/oxlint-plugin/oxlint-plugin-effect-schema/README.md`
  - `.changeset/` (one intent created with `pnpm change`)
- **Approach:**
  1. Extend the rule's README table row with the two markers.
  2. Create the changeset with `pnpm change --bump <level> --summary "<consumer-observable entry>" @systemfsoftware/oxlint-plugin-effect-schema` per `.changeset/README.md`. The rule now accepts code it refused, which consumers can observe, so it is at least `patch`. The body states that fact only.
- **Test expectation:** none -- documentation and release intent; U1's tests carry the behaviour.
- **Verification:** `changeset-check` finds an intent for the package.

## Verification Contract

| Check                             | Command                                                                                      | Proves                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Rule tests, scoped to the package | `pnpm --filter @systemfsoftware/oxlint-plugin-effect-schema test`                            | U1 scenarios, red before and green after |
| Package typecheck and lint        | `pnpm --filter @systemfsoftware/oxlint-plugin-effect-schema typecheck` and its `lint` script | No type or lint regressions              |
| Repo gate                         | `pnpm check:local`                                                                           | REPO-D1 local gate                       |
| CI                                | `gh pr checks --watch --fail-fast`                                                           | REPO-D1 CI gate                          |

Full suites, mutation runs and microVM runs stay in CI (SF-WRK-4, REPO-D3).

## Definition of Done

- U1: every R2 shape passes, every R3 shape reports with KTD4 message data, existing cases unchanged, and the red-then-green run recorded in the PR body.
- U2: README row and changeset present.
- `pnpm check:local` exits 0 after the last edit, and the PR is open with `gh pr checks --watch --fail-fast` exiting 0 on its head.
- No abandoned-attempt code left in the diff.
