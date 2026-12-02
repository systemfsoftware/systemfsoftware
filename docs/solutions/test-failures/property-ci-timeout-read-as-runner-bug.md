---
title: A property that timed out only in CI was read as a runner bug
date: "2026-12-01"
category: test-failures
module: "@systemfsoftware/vitest"
problem_type: test_failure
component: testing_framework
symptoms:
  - "A property passed in every agent run and failed in CI with Vitest's 'Test timed out in N ms … pass a timeout value'"
  - "Agents reported the property runner as broken, or proposed raising the timeout or lowering the run count"
root_cause: missing_information
resolution_type: code_fix
severity: medium
tags: [property-testing, tiers, timeout, vitest, agent-runs]
related_components:
  - packages/runner/vitest
---

# A property that timed out only in CI was read as a runner bug

## Problem

An agent's run selects the `local` tier (100 draws) because `AGENT` outranks `CI`; CI selects `ci` (1000 draws). Every property shares the project's one test timeout, so a property costing 6 ms a draw finishes in 0.6 s for the agent and needs 6 s in CI. Vitest's timeout text names no tier or draw count and advises raising the timeout, so agents concluded the runner was at fault. The runner was correct; the property was too expensive per draw at CI depth.

The cause lives in `@systemfsoftware/vitest`: the tier a run selects (`PropertySettings.tier`) sets each property's draw count, while the test timeout stays the same for every tier. Before this fix, nothing in a timed-out property's failure named its tier or draws.

## Solution

The property now explains its own timeout (`PropertyOutOfTime`): tier, draws made of the tier's budget, time per draw, the `local` tier's budget beside it, a `PROPERTY_TIER=<tier> PROPERTY_SEED=<seed>` rerun, and what to change. No time limit or draw budget changed. See `packages/runner/vitest/README.md`, section "Out of time".

## What is not visible in the code

- **Vitest 5.1 hook order when its own timer fires.** The timer aborts `ctx.signal` but does not interrupt the Effect fiber. The runner's `onTestFinished` hook waits for the program to settle, and `onTestFinished` hooks run before `onTestFailed`. An `onTestFailed` handler therefore sees a property that already finished, so it cannot tell a hung run from a completed one. The draw count has to be snapshotted on the `abort` event (`noteAbandoned`), and `onTestFailed` only rewrites the reported error from that snapshot. Mutating `task.result.errors[0]` in `onTestFailed` does reach the reporter. Verified with a throwaway probe: one draw awaiting a 1.5 s timer under `--testTimeout=500`.
- **Wall time inside a property needs Effect's default `Clock`, not the ambient one.** Property programs run under `TestClock`, so `Clock.currentTimeMillis` never advances. `Clock.Clock.defaultValue()` is the live clock and satisfies the `no-unported-time-source` lint rule, which rejects a direct `performance.now()`.
- **A late property dies; it does not return `false`.** A falsified draw starts shrinking, which spends more of the time that already ran out. A defect leaves `Arbitrary.checkEffect` at once.
- **A new property error must be listed among the failure record's property tags** (`PROPERTY_FAILURE_TAGS` in `@systemfsoftware/vitest`), or the record that `recordOfProperty` (`@systemfsoftware/vitest/failure`) builds carries no `failure`.

## Rejected

A library deadline of draws times a per-draw allowance in every tier. It is a tier-scaled timeout in disguise (nightly's 10 000 draws would get 10 to 60 times the time) and a wall-clock gate that flakes under host load. The test's own timeout stays the only limit; the property stops at nine tenths of it only so its own failure is reported first.

## Prevention

When a property times out only in CI, rerun it at CI depth with the rerun line the failure prints before suspecting the runner. Make each draw cheaper, or delete a test that checks one fixed scenario; never raise the timeout, lower the run count or narrow the generator.

## Related

- `docs/solutions/logic-errors/agent-outranks-ci-run-depth.md`: why agent runs use the `local` tier.
