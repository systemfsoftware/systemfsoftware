---
title: Workflow Success Channel Must Be a Tagged Union of Real Outcomes
date: 2026-09-03
category: architecture-patterns
module: effect-cell-types
component: workflow-decision-channel
problem_type: architecture_pattern
track: knowledge
severity: high
applies_when:
  - Authoring or editing a decision channel passed to Workflow.make
  - Migrating a workflow whose success channel is a single class, a plain record, or a bare scalar
  - Deciding whether a file belongs on the *.workflow.ts surface at all
tags: [effect-ts, workflow, tagged-union, match-exhaustive, declassify]
---

# Workflow Success Channel Must Be a Tagged Union of Real Outcomes

## Context

The error channel of a workflow was policed from the start: `Inhabited` resolves an
uninhabited or untagged error channel to a marker whose property name is the remediation
(`workflow-error-channel-gates.md`). The success channel was not — a workflow could succeed
with a bare `number`, a plain interface record, or a single class. Each is a state machine
hidden in a scalar or a field, the shape defect `CONST-D4` names, and none was refused.

The wrong assumption behind the family-brand rule was that two different identities must
come from the same hand-written symbol: whether classes belong to one decision family, and
what information the decision actually produces. A shared `Symbol.for` key on every variant
only proves the author typed the same key twice; it says nothing about whether the variants
carry a decision at all, and it forced boilerplate on every class and every test fixture. What
makes a two-outcome `Schema.Never` choice fake is structural: two empty tags are a boolean,
and one empty tag beside data is an `Option`.

What catches a fake decision is the decision shape itself, checked in types at `Workflow.make`
through `Inhabited` and `ExclusiveDecisionLaw`, never a hand-copied family key.

## Guidance

An exclusive decision channel obeys these laws:

1. **A union of at least two distinct variants when `error` is `Schema.Never`** — one variant
   is a calculation wearing a decision's shape; the marker is `SingleVariantDecision`.
2. **Each variant with a dispatchable literal `_tag`** — the marker is `UntaggedDecision`.
3. **No `S.TaggedError` on the success channel** — an error belongs on the error schema; the
   marker is `ErrorClassDecision`.
4. **Two outcomes with `Schema.Never` must each carry their own fields** — `OwnFields` counts
   variant fields other than `_tag`, the nominal class `brand` key and symbol keys. Two empty
   outcomes are a boolean (`TwoEmptyOutcomes`: write a function returning a boolean). One empty
   outcome beside a filled one is an `Option` (`OneEmptyOutcome`: return an `Option`, or move
   the refusal to a typed error). Three or more outcomes pass even with empty variants among them.

A list decision (`Schema.Array`) is judged by `EventListLaw` (`TaggedVariants` and
`NoErrorClassDecision`), not by the exclusive-choice count laws: a list of one event type or of
events with mixed empty fields is an event list, not a boolean or an `Option`.

The shape check is **presence, not force**: declared fields and literal tags on the schema's
instance type are what the compiler sees, never runtime provenance.

### The migration ladder

Every site migrates up the ladder, never skipping a rung:

- **Re-author** — a plain record or interface is the decision: promote its real outcome
  dimensions into `S.TaggedClass` variants, each carrying only its valid fields per
  `CONST-D4` in the Stryker fork's TypeScript checker workflow, since moved out of this repo in #429 — `CheckFinished | RetestRequired`).
- **Split** — a single aggregate success variant whose consumer branches on a field is a
  hidden state machine: split by the consumer's actual branching
  (the Stryker fork's `dry-run` workflow — `DryRunPassed | DryRunFailed` from a `{ testCount, failedTestCount }` record; its `plan-instrumentation` workflow — `InPlaceInstrument | EphemeralInstrument`, which also killed a `backupDirectoryHint: ''` sentinel).
- **Declassify** — a workflow with genuinely one outcome is not a decision. The logic folds
  into a plain function inside its owning module with the same logic and signature. Never
  invent a producer-less variant to satisfy the count.

Error channels keep their own rules (`S.TaggedError`, inhabited). A refusal the consumer
renders is a **decision** — promote it to the success union; a genuinely undecidable input
stays an error. The model fixture `admit-decoded-command` workflow in effect-cell-types demonstrates: an over-short id is `Rejected` (success), a negative length `Malformed` (error).

### Why This Matters

A partially migrated tree does not compile, so no site is left behind by design. The second
variant must be derived from the site's real outcome space and keep at least one producer —
an invented variant compiles and corrupts the union's meaning, which is why review checks
every second variant against its decider body (Gate C).

Two toolchain facts shape the enforcement surface:

- `make-body-purity` forbids a decision body from referencing imported values, so decision
  classes are declared in the owning `*.workflow.ts` (imports from a sibling `*.schema.ts`
  are the sealed exception). Fixture workflows declare their own branded variants inline.
- How to spot a boolean or `Option` wearing a workflow's costume: read the `Schema.Never`
  error channel and the variant field lists, not the class names. Empty `{}` fields on one or
  both variants mean no payload differs except the tag.
- What catches regressions: refusal and acceptance assertions together over `Inhabited` and
  `Workflow.make` callability. A law tested only by refusals can over-refuse lists or typed-error
  decisions while its refusal pins stay green.

## When to Apply

- Every `*.workflow.ts` file: `Workflow.make` demands the shape, so compliance is
  construction-time, not review-time.
- When a "workflow" can produce exactly one outcome, fold it into a plain function inside
  its owning module instead of stretching a union.
- When a consumer branches on a field of an aggregate decision, split the aggregate into
  variants named by the branch.

## Examples

Before — a single class with a status field:

```ts
export class CheckerDecision extends S.TaggedClass<CheckerDecision>()('CheckerDecision', {
  results: S.Array(MutantResult),
  needsRetest: S.Boolean,
}) {}
```

After — split by the consumer's real branch, with one producer per variant and no family symbol:

```ts
export class CheckFinished extends S.TaggedClass<CheckFinished>()('CheckFinished', {
  results: S.Array(MutantResult),
}) {}

export class RetestRequired extends S.TaggedClass<RetestRequired>()('RetestRequired', {
  results: S.Array(MutantResult),
  needsRetest: S.Boolean,
}) {}
```

The consumer dispatches `Match.tag('CheckFinished', …)` / `Match.tag('RetestRequired', …)` +
`Match.exhaustive`; the second variant is produced by the `needsRetest` branch of the
decider, never invented.

## Related

- `docs/solutions/architecture-patterns/workflow-error-channel-gates.md` — the error-channel
  twin of this document; the two gates travel as a pair.
- `docs/solutions/architecture-patterns/constructor-rule-boundary.md` — the markers only bite
  at the `Workflow.make` call site, so `make` (not the annotation form) is load-bearing.
- `@systemfsoftware/effect-machine` `README.md` — the `Workflow.make` refusal table and outcome-field rules.
- `docs/plans/2026-09-03-1617-fix-workflow-success-channel-tagged-union-plan.md` — the full
  requirement set (R1-R10) and the site-by-site rationale (KTD4).
