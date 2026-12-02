---
title: A property that runs out of time explains itself - Plan
type: feat
date: 2026-12-01
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# A property that runs out of time explains itself - Plan

## Goal Capsule

- **Objective:** an agent that reads a CI failure for an `it.prop` property that ran out of time knows, from that failure alone, that the property is too expensive per draw at the CI tier's draw count, why its own run passed, and the one command that reproduces the failure at CI depth — so it fixes the property instead of blaming `@systemfsoftware/vitest`.
- **Means:** the property counts its draws against the test's own timeout, stops just short of it, and fails with a structured error; when Vitest's timer fires first, the same text replaces Vitest's message (KTD1, KTD2).
- **Authority:** the request and the decisions marked settled below outrank this plan; this plan outranks implementer preference.
- **Stop conditions:** stop and report if a change would raise, scale, or replace any test timeout, change any tier's draw count, or let a property pass having drawn fewer than its budget.
- **Execution profile:** one PR in this repository, package `packages/runner/vitest` only, with a changeset.

## Product Contract

### Summary

When a property runs out of time, `@systemfsoftware/vitest` replaces Vitest's bare "Test timed out in N ms … pass a timeout value" with its own failure naming the tier, the draws done out of the budget, the time per draw, the local tier's draw count, a rerun line at the same tier and seed, and what to change.

### Problem Frame

Agents keep reporting the property runner as broken because a property passes in their own run and times out in CI, and nothing tells them CI draws more. An agent's run selects the `local` tier (100 draws) because `AGENT` outranks `CI`; CI selects `ci` (1000 draws). Every property gets the project's ordinary test timeout, so a property costing 6 ms a draw finishes in 0.6 s for the agent and needs 6 s in CI. Vitest's timeout message names neither tier nor draws and advises raising the timeout, which is the one remedy ruled out here. The tier table lives in the README, which an agent reading a failure never opens.

### Requirements

- R0. If this unit fixed a defect or solved a problem whose cause no file in the diff already explains, the PR adds a `docs/solutions/` file that names that cause and where it lives by package and exported symbol (not a line number or code path, which rot); a file that only restates the PR title does not meet this.
- R1. When a property does not finish its draws within its test's timeout, the test fails with a failure that names: the property; the tier; draws completed and the tier's total; elapsed time and the test's timeout; the mean time per draw; and the `local` tier's draw count, so the reader sees why a dev run passed.
- R2. The failure carries a rerun line that reproduces the run at the same depth: `PROPERTY_TIER=<tier> PROPERTY_SEED=<seed>` ahead of the existing per-test rerun command.
- R3. The failure says in the library's own words that this is the property's cost, not a runner fault, and what to change: make each draw cheaper (draw smaller or in-domain inputs, move fixed setup out of the draw) or delete a test that checks one fixed scenario; raising the timeout, lowering the run count or narrowing the generator hides the cost. It names no external rule, document or rule ID.
- R4. The failure contains no advice to raise a timeout. Where Vitest's own timer fires first, the reader still sees R1–R3 instead of Vitest's advice.
- R5. No time limit changes: the test's own timeout is the only limit; no tier's draw count changes; a property never passes on fewer draws than its budget.
- R6. A property with no timeout (`timeout` 0 or infinite) and properties run outside a Vitest test (`recordOfProperty`, `recordOfFile`) behave exactly as today.
- R7. The README's tier section documents the out-of-time failure and the `PROPERTY_TIER` rerun.

### Acceptance Examples

- AE1. A property under the `ci` tier, timeout 5000 ms, that has drawn 412 of 1000 when the stop point passes, fails with a `PropertyOutOfTime` failure whose message reads, in substance: "ran out of time: 412 of 1000 draws in 4500 ms (10.9 ms per draw) under the `ci` tier; the test's timeout is 5000 ms. A dev run (AGENT set) uses the `local` tier's 100 draws, which is why it passes there." followed by the R3 guidance and `PROPERTY_TIER=ci PROPERTY_SEED=<seed> pnpm --filter … vitest run … -t "<name>"`.
- AE2. The same property under `local` with every draw fast passes, and its output is unchanged from today.
- AE3. A property whose single draw blocks past the timeout fails with Vitest's timeout, and the reported message is R1–R3 text with the live draw count (for example 0 of 1000), not "pass a timeout value".

### Scope Boundaries

- Out: any change to `testTimeout`, `BUDGETS`, `tierOf`, or the shared `vitest-config` timeouts.
- Out: annotating time per draw on passing runs (judged noise).
- Deferred for later: deterministic cost signals (discard ratio, distinct-input ratio, drawn size).

### Sources

- An outside design review, which redirected an earlier per-draw-deadline design to this approach.
- `docs/solutions/logic-errors/agent-outranks-ci-run-depth.md`.

## Planning Contract

### Key Technical Decisions

- KTD1. The stop point is 90% of the test's own `ctx.task.timeout`, checked before each draw against an injected wall clock. Stopping early exists only so the library's error lands before Vitest's timer; it fails the test, it never shortens a passing run. A fraction scales with whatever timeout the project set, so no new constant ties the library to one host or repo. (session-settled: user-approved — chosen over a library deadline of draws × a per-draw allowance in every tier: that is a tier-scaled timeout in disguise and a wall-clock gate that flakes at host load 60–100.)
- KTD2. When Vitest's timer fires before the stop point (one draw blocking past it, or setup eating the margin), Vitest aborts `ctx.signal` without interrupting the property, waits for it to settle in `onTestFinished`, and only then runs `onTestFailed`, when the property has already finished. So the meter is snapshotted on the `abort` event, and an `onTestFailed` handler rewrites the reported error's message from that snapshot to the same R1–R3 text. Verified in Vitest 5.1 that a message changed in `onTestFailed` reaches the reporter.
- KTD3. The clock is a port, not the ambient `Effect.Clock`: property programs run under `TestClock` (`runner.ts` `clockLayerOf`), so that clock never advances in real time. Production reads Effect's default live `Clock` (`Clock.Clock.defaultValue()`); tests inject a fake (TEST-1: no real time in tests).
- KTD4. The library restates the guidance in its own words and cites nothing external. (session-settled: user-directed — chosen over citing the org constitution's rule ID: the library is independent of the org's rules; restating is allowed, citing is not.)
- KTD5. Agent runs stay at the `local` tier. (session-settled: user-directed — chosen over running agents at CI depth: agent loops must stay fast.)
- KTD6. `PropertyOutOfTime` is a new `Schema.TaggedError` beside `PropertyExhausted` in `src/internal/property/error.schema.ts`, exported like it, carrying `property`, `tier`, `draws`, `elapsedMs`, `timeoutMs`, `localRuns` and `replay`. Its message is one pure formatter shared with the Vitest-timeout rewrite.

### Assumptions

- Effect's scheduler yields between draws of a long `checkEffect`, so the per-draw check runs before Vitest's timer for properties whose draws each take well under 10% of the timeout. AE3 covers the case where it does not.
- `PropertyTask` can carry the test's timeout and a live draw counter without changing the public `PropertyRuntime` contract for recorded runs, which pass no timeout (R6).

### Sequencing

U1 then U2 then U3, one PR.

## Implementation Units

### U1. Out-of-time failure and its message

- **Goal:** R1–R4 text and the error type, as pure functions.
- **Requirements:** R1, R2, R3, R4, KTD4, KTD6.
- **Files:** `packages/runner/vitest/src/internal/property/error.schema.ts`, `packages/runner/vitest/src/internal/failure-record.ts`, `packages/runner/vitest/src/mod.ts` (export), test `packages/runner/vitest/tests/property-out-of-time.runner.test.ts`.
- **Approach:** add `PropertyOutOfTime`; a pure formatter from its fields to the message lines; teach the failure record to render its rerun line with `PROPERTY_TIER=<tier> PROPERTY_SEED=<seed>` ahead of the existing command, following how `replayPrefixOf` prefixes a replay.
- **Test scenarios:** AE1's fields render every R1 item and the rerun prefix; the text contains no "timeout value", "testTimeout" or rule-ID wording; per-draw time with 0 completed draws renders without dividing by zero.
- **Verification:** `pnpm --filter @systemfsoftware/vitest exec vitest run tests/property-out-of-time.runner.test.ts`.

### U2. Count draws and stop before the timeout

- **Goal:** the engine fails with `PropertyOutOfTime` at the stop point.
- **Requirements:** R1, R5, R6, KTD1, KTD3.
- **Files:** `packages/runner/vitest/src/internal/property/engine.ts` (`guardedVerdict`, `program`, `PropertyTask`), `packages/runner/vitest/src/internal/runner.ts` (`propertyTaskOf` passes `ctx.task.timeout`), `packages/runner/vitest/src/internal/recorded-run.ts` (inject a clock in tests), same test file as U1.
- **Approach:** `PropertyTask` gains an optional deadline and clock; `guardedVerdict` increments a live counter and, past the stop point, ends the check so the program fails with `PropertyOutOfTime` — never a falsified draw (which would start shrinking) and never a pass. No deadline means today's behaviour.
- **Test scenarios:** a fake clock that advances per read stops a 1000-draw property at the stop point with the counted draws; a clock that never passes the stop point leaves a passing property passing with every draw run; timeout 0 never stops; `recordOfProperty` without a deadline is unchanged; an `it.effect.prop` stops the same way.
- **Verification:** the U1 command plus `tests/property-exhausted.runner.test.ts` and `tests/property-settings.runner.test.ts`.

### U3. Rewrite Vitest's own timeout, and document

- **Goal:** AE3 and R7.
- **Requirements:** R4, R7, KTD2.
- **Files:** `packages/runner/vitest/src/internal/runner.ts` (`runProperty`), `packages/runner/vitest/README.md`, `.changeset/*` via `pnpm change --bump minor`.
- **Approach:** snapshot the meter on `ctx.signal`'s `abort` and register `ctx.onTestFailed`; when the snapshot shows an unfinished run, replace the reported error's message with U1's text. Add an "Out of time" paragraph to the README's tier section.
- **Test scenarios:** none committed: the path needs Vitest's real timer, and tests use no real time. Verified instead with a throwaway probe (one draw awaiting a 1.5 s timer under `--testTimeout=500`) whose reported failure was the R1–R3 text.
- **Verification:** the U1 command; README renders the new paragraph.

## Verification Contract

| Gate                                         | Command                                                      |
| -------------------------------------------- | ------------------------------------------------------------ |
| Package tests (scoped, never the full suite) | `pnpm --filter @systemfsoftware/vitest test`                 |
| Types                                        | `pnpm --filter @systemfsoftware/vitest typecheck`            |
| Lint                                         | `pnpm --filter @systemfsoftware/vitest lint`                 |
| Repo gate                                    | `pnpm check:local`                                           |
| Changeset                                    | `.changeset/` entry, `minor`, consumer-observable facts only |

## Definition of Done

- AE1 and AE2 hold as tests and AE3 holds by the recorded probe; R5 holds by inspection: no diff touches a timeout value, `BUDGETS` or `tierOf`.
- No string in the package names an external rule ID.
- Abandoned-attempt code removed; changeset present; `pnpm check:local` exits 0.
