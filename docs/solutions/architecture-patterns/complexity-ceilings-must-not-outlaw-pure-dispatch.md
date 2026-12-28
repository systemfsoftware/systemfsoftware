---
title: Complexity ceilings must not outlaw pure dispatch
date: 2026-12-21
last_updated: 2026-12-28
category: architecture-patterns
module: effect-cell-types
problem_type: architecture_pattern
component: tooling
severity: medium
applies_when:
  - designing a complexity or purity rule for decision functions
  - replacing imperative shell branching with exhaustive tagged dispatch
  - extending a rule from one callback to its local helper graph
  - attributing a numeric cyclomatic-complexity limit to functional-domain modeling
tags:
  - cyclomatic-complexity
  - pure-decisions
  - exhaustive-matching
  - effect-ts
  - lint-rules
  - functional-core
---

# Complexity ceilings must not outlaw pure dispatch

> **Changed 2026-12-28.** The limits this page argued against are back: `make-body-purity` refuses `if`, `? :`, `&&`, `||`, loops and `switch` past one guard in a `Workflow.make` body, `complexity` is 1 in `*.workflow.ts` and 2 elsewhere under `src/`. Exhaustive `Match` dispatch, the form the first example shows, passes them. What still holds here is that variant count is not a defect, that I/O stays banned through helpers, and that no domain choice hides in the shell.

## Context

The wrong assumption was that a universal `CC = 1` or pipe-only rule would force better functional-core design. That confuses two different measurements: McCabe complexity counts decision paths, while the repository's syntactic decision rule counts uncontrolled statement forms. A closed match with four outcomes has several McCabe paths but can still be one total, pure dispatch with no imperative control-flow keywords.

`settleRemoteRead` is the positive control. Its decision uses ordinary pure predicates, numeric comparisons, collection helpers and nested `Match.when` expressions to produce four closed outcomes. A transitive pipe-only or `CC = 1` rule rejects the decision the architecture intends to preserve while doing nothing to distinguish that valid pure branching from domain routing hidden in an Effect shell.

## Guidance

Enforce the boundary by what code does, not by how many pure outcomes it has:

- A pure decision may dispatch exhaustively over any finite tagged union. Variant count is not a defect.
- Numeric predicates, collection predicates, ordinary helper functions and pure conditional expressions are valid decision logic.
- I/O prohibition must close transitively over local helpers and imports. A clock, network call or random source does not become pure when extracted into a schema helper.
- Domain routing must not hide in shell configuration, including `onDone` tag predicates, wildcard transition fallbacks or helpers that construct state targets outside the decision.
- Shell plumbing complexity and pure-decision shape are separate constraints. Do not replace both with one universal number.
- Do not attribute a numeric CC ceiling or pipe-only syntax mandate to Wlaschin or Seemann. Their relevant constraint is the impure → pure → impure boundary.

A new rule needs two positive controls before its negative cases: an accepted pure decision with several outcomes and pure helpers, and accepted shell plumbing with no domain choice. If either control fails, the rule measures syntax rather than the architectural boundary.

## Lifting a ceiling means linting what it refused

The wrong assumption is that one rule holds the limit, so deleting its ban lifts it. The ban on branching had two holders: `make-body-purity` in `@systemfsoftware/oxlint-plugin-dmmf-workflow`, and the `complexityOverrides` export of `@systemfsoftware/oxlint-config-dmmf`, which capped every function at 2 through oxlint's stock `complexity` rule. With only the first gone, a decision with two `if`s is still refused.

A limit is what the whole preset does to a file, so a rule's own tests cannot show that it is gone. They load that rule alone.

- **How to spot it:** the refusal keeps its effect under another rule's name. A codebase where no decision function ever scores above the old cap is a second sign: nobody writes that way unless something forces it.
- **What would have caught it:** write the code the change is meant to allow, lint it with the preset a consumer extends, and read every diagnostic. Do it before the change and after.

## Why This Matters

A complexity metric can be reduced by extracting branches into helpers without changing behavior. A pipe-only rule can therefore produce fragmented indirection while missing the actual defect: an Effect callback that performs I/O and chooses a domain state.

The useful invariant is not “few branches.” It is:

```text
pure decision: closed typed input -> exhaustive closed outcome
impure shell:  execute effects and interpret that outcome; never invent it
```

This keeps all domain outcomes visible to the type checker and the pure decision independent of services. It also allows natural domain code rather than forcing every numeric comparison into an artificial tagged encoding merely to satisfy a syntax counter.

## When to Apply

- A proposed lint rule bans `Match.when`, helper functions, block bodies or every conditional in pure code.
- A machine callback routes an external result through tag guards or a catch-all target.
- A helper extraction changes the measured complexity without changing where the decision occurs.
- A schema or utility import hides ambient time, randomness or I/O behind an apparently pure call.
- A design document cites a numeric complexity threshold as a functional-programming requirement rather than a repository-specific choice.

## Examples

**Valid pure dispatch:** several outcomes, one closed decision.

```ts
const classify = (observation: Observation) =>
  Match.value(isQuiet(observation)).pipe(
    Match.when(true, () => settled(observation)),
    Match.when(false, () =>
      Match.value(isExpired(observation)).pipe(
        Match.when(true, () =>
          Match.value(hasNoSpans(observation)).pipe(
            Match.when(true, () => absent(observation)),
            Match.when(false, () => unfinished(observation)),
            Match.exhaustive,
          )),
        Match.when(false, () => stillGrowing(observation)),
        Match.exhaustive,
      )),
    Match.exhaustive,
  )
```

The numeric predicates inside `isQuiet`, `isExpired` and `hasNoSpans` remain pure. Their branch count is not an architectural violation.

**Invalid shell routing:** the external result chooses the state outside the pure decision.

```text
onDone: [
  { guard: ({ event }) => event._tag === "ReadSettled", target: "Settled" },
  { guard: ({ event }) => event._tag === "ReadAbsent", target: "Absent" },
  { target: "Waiting" },
]
```

The fallback can also absorb a newly added outcome silently. Move the complete mapping into the pure decision and let the shell interpret its closed directive.

**Invalid purity evasion:**

```ts
const decide = (input: Input) => classify(input, stamp())
```

If `stamp` reads the clock through a local or imported helper, extraction has not made the decision pure. The call and import graph must carry the prohibition.

## Related

- `docs/solutions/architecture-patterns/constructor-rule-boundary.md` — choose the enforcement channel that can read the property rather than assuming one mechanism covers another.
- `docs/solutions/architecture-patterns/make-boundary-owns-a-decision.md` — the constructor boundary that owns decision membership.
