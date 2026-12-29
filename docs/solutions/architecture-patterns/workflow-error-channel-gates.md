---
title: Workflow Error Channel Gates
module: effect-cell-types
component: workflow-error-channel
tags: [effect-ts, constitution, workflow, tagged-error, match-exhaustive]
problem_type: architecture_pattern
track: knowledge
applies_when:
  symptoms:
    - A `*.workflow.ts` file returns `Either<Decision, never>` and was accepted as a workflow
    - A workflow's decision variant extends `S.TaggedError`, an error class on the success channel (refused by `Workflow.ErrorClassDecision`)
    - '`Match.value(primitive).pipe(Match.when, Match.orElse)` is used where `Match.exhaustive` would suffice'
  root_cause: workflow implementation drift from the workflow error-channel gates (inhabited, tagged error variants via exhaustive closed-union dispatch and one producer per variant)
  resolution_type: pattern-alignment
---

# Workflow Error Channel Gates

## Context

A workflow that interpreted a subprocess verdict was written as `Either<VerdictDecision, never>` —
a "total" decision shape where every domain outcome lands in the `Right` channel.

The same code also routed JSON parse errors through an `Either.match` whose `onLeft` returned
`null` — collapsing a typed error into `null` and then dispatching as if no error existed. The
mutator cannot kill what the type system refuses to name.

## Guidance

Apply the three gates that govern the error channel of a workflow:

**Gate A — error variants extend `S.TaggedError`, never `S.TaggedClass`.** A `TaggedClass` is data; a `TaggedError` is an error. The convention exists because errors flow through Effect's `catchTag` / `catchTags` machinery and need an `_tag` discriminator plus the schema metadata that `TaggedError` provides. Use the same pattern as `SandboxBootError` in `@systemfsoftware/effect-microsandbox`:

```ts
// RIGHT
export class VerdictError extends S.TaggedError<VerdictError>()('VerdictError', {
  raw: S.String,
}) {}

// WRONG — Tag is right, but the class is a TaggedClass, not a TaggedError
export class MalformedJson extends S.TaggedClass<MalformedJson>()('MalformedJson', {
  raw: S.String,
}) {}
```

> **Superseded (2026-09-26).** The only channel-placement rule `Workflow.make` enforces is that no decision variant is a `Schema.TaggedError` (refused with the `Workflow.ErrorClassDecision` marker, whatever the error channel, `Schema.Never` included). An error variant may be a `TaggedClass` or a `TaggedError`, and a refusal may sit on either channel: put it on the error channel when an operator would count the outcome as the use case failing.

**Gate B — primitive dispatch over open shapes uses `Match.value` with terminal `orElse`; closed unions use `Match.tag` + `Match.exhaustive`.** A primitive (number, string) is an open shape — `Match.value(result.code).pipe(Match.when(2, ...), Match.when(0, ...), Match.orElse(...))` is legal because the primitive has infinitely many values. A closed tagged union (e.g. `ExitBlock | ExitParse | ExitOther`) is not — dispatch must terminate with `Match.exhaustive` so adding a variant forces a compile error.

One interpreter can carry BOTH shapes layered: a primitive (`result.code` → `orElse` is legal)
dispatches into a closed `ExitKind` union (→ `Match.exhaustive` is required). The `ExitKind`
union exists specifically to give `Match.exhaustive` a closed shape to bite on. Without it, the
dispatch is unfalsifiable — `Match.orElse` on a primitive swallows any new exit code silently.

**Gate C — error variants are produced by some step; every variant has at least one producer.** A workflow with exactly one detectable failure mode — the process exited `0` but its stdout was not parseable as the expected JSON shape — declares exactly one error variant. If you find yourself unable to list which step produces a given variant, the variant is dead and should be removed.

## Why This Matters

Constitution `CONST-P1` (Purity) and `CONST-D2` (Each Error Its Own Variant) are carried by construction and lint, not by a skill: `Workflow.make` checks the error schema at construction time (`UntaggedError` refuses an untagged error; decisions that cannot fail declare `error: Schema.Never`), and the `effect-workflow` plugin's `make-body-purity` and `workflow-match-exhaustive` rules bind the file at lint time. The remaining gates — the `S.TaggedError`-over-`S.TaggedClass` choice and one producer per variant — are held by review, not by a deterministic gate. A workflow with `never` in the error channel that bypasses the constructor can still typecheck and still pass `pnpm check` — the violation is invisible to the compiler and to the test suite. The next contributor who adds a real failure mode will either smuggle it into a `Warning` (silently collapsing two distinct failures) or add it as a `boolean` field on a decision (violating `CONST-D2`). The mistake reproduces because nothing in the build chain catches it.

The 100% mutation gate is the other failure mode this prevents: a workflow that swallows `Either.left` to `null` is unfalsifiable. The mutator changes the parse path to always succeed and the test still passes because the workflow never branched on the failure in the first place.

## When to Apply

- Every `*.workflow.ts` file under `packages/**/src/`
- During code review: if the signature is `Either<X, never>`, push back — total workflows are `Allow | Block` with no other named variants, and most "total" workflows are actually hiding a failure mode
- When a workflow dispatches on a primitive and reaches for `Match.exhaustive`: derive a closed tagged union first, then dispatch

## Examples

**Before** — workflow with `never` error channel and silent parse-failure collapse:

```ts
export const interpretVerdict = (
  result: VerdictResult,
  event: string,
): Either.Either<VerdictDecision, never> =>
  Either.right(
    Match.value(classifyExit(result.code)).pipe(
      Match.tag('ExitTwo', () => new Block({ ... })),
      Match.tag('NonZeroNonTwo', () => /* Allow or Warning */),
      Match.tag('ExitZero', () =>
        decideFromParsed(
          Either.match(parseOutput(result.stdout), {
            onLeft: () => null,   // <-- failure swallowed
            onRight: (p) => p,
          }),
          event,
        )),
      Match.exhaustive,
    ),
  )
```

**After** — workflow with a real error variant, dispatch through a closed `ExitKind` union, `S.TaggedError` for the error:

```ts
export class VerdictError extends S.TaggedError<VerdictError>()('VerdictError', {
  raw: S.String,
}) {}

class ExitBlock extends S.TaggedClass<ExitBlock>()('ExitBlock', {}) {}
class ExitParse extends S.TaggedClass<ExitParse>()('ExitParse', {}) {}
class ExitOther extends S.TaggedClass<ExitOther>()('ExitOther', {}) {}

const ExitKind = S.Union(ExitBlock, ExitParse, ExitOther)

export const interpretVerdict = (
  result: VerdictResult,
  event: string,
): Either.Either<VerdictDecision, VerdictError> =>
  Match.value(classifyExit(result.code)).pipe(
    Match.tag('ExitBlock', () => Either.right(new Block({ reason: blockReason(result.stderr, event) }))),
    Match.tag('ExitParse', () =>
      Either.match(parseOutput(result.stdout), {
        onLeft: () => Either.left(new VerdictError({ raw: result.stdout })),
        onRight: (parsed) => Either.right(decideFromParsed(parsed, event)),
      })),
    Match.tag('ExitOther', () => Either.right(decideFromNonStandardExit(result.stderr))),
    Match.exhaustive,
  )
```

**Executor side** — the executor must handle the new error variant. `Either.merge` no longer works because `Left` is now reachable:

```ts
const verdict = interpretVerdict(result, event)
const decision = Either.match(verdict, {
  onLeft: (err) =>
    Match.value(err).pipe(
      Match.tag('VerdictError', (e) =>
        new Warning({ message: `Process exited 0 but produced invalid JSON: ${e.raw.slice(0, 200)}` })),
      Match.exhaustive,
    ),
  onRight: (d) => d,
})
```

## Verification

- `grep -n 'Either<.*, never>' packages/**/*.workflow.ts` returns only files where the workflow genuinely has zero failure modes (rare; `Allow | Block` total decisions).
- The compiler refuses a decision variant that extends `S.TaggedError` (`Workflow.ErrorClassDecision`); an error variant may extend either `S.TaggedClass` or `S.TaggedError`.
- Property tests (where they exist) assert the error channel: `Either.isLeft(...)` cases prove the failure variant is reachable, not just theoretically defined.

## See Also

- The `Workflow` constructor's `UntaggedError`, `SingleVariantDecision` and `ErrorClassDecision` refusals — the enforcement that gives this document its gates
- The success-channel twin of this document — the tagged-union constraint on the decision channel — is enforced by the `SingleVariantDecision`, `UntaggedDecision`, `ErrorClassDecision`, `TwoEmptyOutcomes` and `OneEmptyOutcome` refusals of the same constructor, with no family symbol required
- `CONSTITUTION.md` `CONST-D2` (Each Error Its Own Variant) and `CONST-T3` (Mutation Is the Measure)
- `SandboxBootError` and its sibling `MicroVM` errors in `@systemfsoftware/effect-microsandbox` — reference usage of `S.TaggedError` in the monorepo
