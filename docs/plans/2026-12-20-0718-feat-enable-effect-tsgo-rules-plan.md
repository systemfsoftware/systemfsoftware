---
title: Enable the three Effect tsgo lint rules in the recommended preset - Plan
type: feat
date: 2026-12-20
artifact_contract: ce-unified-plan/v1
execution: code
---

# Enable the three Effect tsgo lint rules in the recommended preset - Plan

## Goal Capsule

- Objective: `effecttsgo/new-schema-class`, `effecttsgo/deterministic-keys`, and `effecttsgo/async-function` fail lint in every repository extending `@systemfsoftware/oxlint-config-recommended` instead of printing only as compiler-plugin diagnostics.
- Means: remove the three rules from `tsgoRulesPendingAdoption`, shrink the parity test exemption to `effecttsgo/unstable-api-usage`, and make the workspace itself pass the three rules at `error`.
- Execution profile: one PR in the systemfsoftware repository; major changeset for the recommended preset and patch changesets for publishable packages whose sources changed.
- Stop conditions: stop and report if the workspace cannot pass one of the three rules without loosening another rule, suppressing a diagnostic, or changing consumer-visible behaviour beyond the deterministic service/error key rename.
- Finish and ship: verification is `pnpm check:local` and per-package lint/test on the changed packages; the PR is opened and watched to green.

## Problem

The pinned Effect language service reports these three diagnostics as `TS377…` lines but the shared tsconfig sets `ignoreEffectErrorsInTscExitCode`, so a cold typecheck prints them while still exiting 0. The oxlint preset is the gate for enabled rules, and these three sit in `tsgoRulesPendingAdoption`, so lint is silent on them too. They fail nothing today.

## Requirements

- R1. `libraryRules` and `entryRules` in `@systemfsoftware/oxlint-config-recommended` set `effecttsgo/new-schema-class`, `effecttsgo/deterministic-keys`, and `effecttsgo/async-function` at `error`.
- R2. `tsconfig-parity.test.ts` still requires every tsconfig `error` diagnostic to be enabled at `error` in the preset; only `effecttsgo/unstable-api-usage` remains exempt.
- R3. Workspace packages pass the three rules: Schema classes constructed with `.make`, Effect service and error keys named by module path, and no `async` functions.
- R4. Release intents describe only consumer-observable changes: the preset major, and patch bumps for publishable packages whose `src/` changed; the changelog states the deterministic service key rename where it changes an exported key string.

## Units

1. Preset: remove the three rules from `tsgoRulesPendingAdoption`; update the parity test exemption list.
2. Workspace adoption: `.make` constructors, module-path keys, and Effect programs or explicit Promise chains replacing async functions; keep concurrency and release/close behaviour intact.
3. Release intents: major changeset for the recommended preset, patch changesets for packages with `src/` changes, accurate changelog wording.

## Verification

- Per-package `pnpm run lint` and the parity test suite pass on the preset package.
- `pnpm exec turbo run typecheck test` passes on the changed packages.
- `pnpm change check` accepts the changeset set.

## Out of scope

- `effecttsgo/unstable-api-usage`, which stays printed-only until the lint rule can carry the allowlist.
- Consumer repositories pinning an older preset version; they adopt the major change by bumping.
