---
title: Restoring a rule set brings back the limits a later change lifted
category: logic-errors
module: oxlint preset wiring
date: 2026-12-29
problem_type: logic_error
component: lint_plugin_delivery
severity: high
symptoms:
  - "a pure decision using `if` / `else if` / `else` is refused again after a change meant to restore unrelated workflow rules"
  - "a `complexity` cap and a control-flow ban return in the shared presets although each was lifted by a separate change"
root_cause: config_error
resolution_type: code_fix
tags:
  - oxlint
  - lint-config
  - rule-restore
  - complexity
  - control-flow
---

# Restoring a rule set brings back the limits a later change lifted

## Problem

A change that restores a named bundle of rules copies the bundle's state from an older revision. If a rule or limit in that bundle was separately relaxed or lifted since that revision, the restore brings it back too: the shared preset refuses code the repository decided to allow, including pure decisions that branch with `if` / `else if` / `else`. The restored rule's own tests return alongside it and pass, so every suite is green while the allowed code is refused.

## The wrong assumption

"Restore the strict workflow rules" reads as restoring one named concern, not as restoring every prohibition the old revision held. The branching ban had two holders: `make-body-purity` in `@systemfsoftware/oxlint-plugin-dmmf-workflow` refused control-flow keywords past one guard, and `@systemfsoftware/oxlint-config-dmmf` capped every function under `src` through oxlint's stock `complexity` rule. Both had been removed as a separate decision. The restore replayed the whole rule set and named the returned limits as expected, so every restored unit agreed with itself.

## How To Spot It

- A restore adds back a refusal whose removal is recorded as a separate decision (a withdrawn rule, a lifted cap, a loosened scope), and the restored tests assert that refusal.
- The removal and the restore each read as intentional in isolation; only reading them against each other shows the contradiction.
- The rule's own tests pass, and only linting the code the removal allowed through the complete preset a consumer extends finds the refusal, under one holder's name or the other.

## Why This Matters

A rule set is a snapshot, so a restore can reverse a later decision without naming it. A rule's own suite checks each rule against that snapshot, so the contradiction is visible only at the complete preset. Without a positive control on that preset, the only signal is a later author's surprise when legal code is refused.

## What Would Have Caught It

- A preset-level positive control in the tree: lint a fixture the lifted limit refused — a `*.workflow.ts` decision that branches with `if` / `else if` / `else` — with the complete preset consumers extend, and require no diagnostic. A restore of either holder fails it.
- Before accepting a restore of a rule bundle, compare its rules with every change since the source revision, and carry back only the rules the restore names. A rule whose lifting is a separate recorded decision stays out, including its preset override and its old refusal tests.

## Related

- `docs/solutions/architecture-patterns/complexity-ceilings-must-not-outlaw-pure-dispatch.md` — why a complexity ceiling must not outlaw pure dispatch, and how a limit can have two holders.
