---
title: "A service read that dies when the service is missing fails lint"
type: feat
date: 2026-11-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# A service read that dies when the service is missing fails lint

## Goal Capsule

**Objective:** An Effect program can no longer compile its way past a missing service. If code reads a service optionally and dies when it is absent, lint fails before merge. The fix is one of two shapes: put the dependency back in the requirement type, where the compiler checks it, or turn absence into a typed failure the caller must handle.

**Product authority:** the maintainer's request to stop optional service reads from being used as an escape hatch while keeping them for legitimate optional services. A cross-model design review settled the rule's shape, recorded under Key Decisions.

**Open blockers:** none.

## Product Contract

### Summary

Add one rule to `oxlint-plugin-effect-platform`. It flags an `Effect.serviceOption` read whose own None path ends in a defect. Optional reads that fall back, skip, or fail with a typed error stay legal with no annotation.

### Problem Frame

`Effect.serviceOption(Tag)` removes `Tag` from the requirement type. That is right when absence is a real branch. When the absent branch dies instead, the program tells the compiler it does not need `Tag` but still cannot run without it. Typecheck and lint both pass, and the first missing provision shows up as a production defect.

A downstream incident had exactly this shape. A refactor replaced a typed engine argument with a helper that read the engine optionally and died on absence. Request handlers ran in a context that never held the engine. Typecheck and lint passed, and every request that started a durable workflow died. The rule reports that helper. It does not report a sibling it left behind: a module-level stub engine whose methods call a separate `die` helper, returned from a fallback branch (Scope Boundaries).

A blanket ban on `serviceOption` would have caught it. It would also fail the many legitimate reads: services present at deploy time but not at runtime, optional test fakes, optional telemetry, and per-request guards that fail closed with a typed error. The ban would then grow an allowlist, which this repository's law forbids.

### Requirements

**What fails**

- R1. A read fails lint when a defect is reachable while that read's `Option` is None. The defects are `Effect.die`, `Effect.failCause` of `Cause.die(…)`, a `throw` statement, `Option.getOrThrow` and `Option.getOrThrowWith`, and `Effect.orDie` applied to `Effect.fromOption` of the read.
- R2. The None branch of a read is any of these. Each comes in data-first, data-last and `.pipe` form, and handlers may have expression or block bodies:
  - the `onNone` handler of `Option.match`
  - the fallback handler of `Option.getOrElse`
  - `Option.getOrThrow*` itself
  - the branch of a conditional or `if` that runs when the read is None: the consequent of `Option.isNone(v)` or `!Option.isSome(v)`, the alternate of `Option.isSome(v)` or `!Option.isNone(v)`, and the statements after an `if (Option.isSome(v)) return …` in the same block

  The read reaches those through `Effect.map` (handlers return plain values), through `Effect.flatMap` (handlers return effects), through `const v = yield* serviceOption(T)` in the same function, or inline as `yield* serviceOption(T)` in the argument. A defect counts when any path through the None branch reaches it, including behind a further condition (KD2). A defect reachable only when the read is Some, or elsewhere in the same function, does not count.
- R3. The rule judges what the code does, never names or paths. Namespace, aliased and named imports from `effect`, `effect/Effect`, `effect/Option` and `effect/Cause` resolve to the same calls, through the shared `import-origin` resolver the plugin already uses (SF-GATE-4).

**What stays legal**

- R4. An optional read whose absent branch returns a fallback, skips the work, or fails with a typed error (`Effect.fail`, `Effect.fromOption(() => new E())`) passes with no annotation.
- R5. There is no sanctioned escape hatch: no allowlist, no disable comment, no warning level (SF-GATE-6). A dependency that must be present goes back into the requirement type with `yield* Tag`. This holds for code implementing a framework interface that fixes its requirement type, such as an engine implementing `WorkflowEngine.Encoded`: it takes the per-run value as a construction argument or keys it by the execution's own identifier.

**Diagnostic**

- R6. The rule is `effect-platform/no-die-on-service-option`. Its message follows OP-D1 in one line: `A defect on a missing service is forbidden. Expected: <Tag> in the requirement type, or a fallback, a skip or Effect.fail on None. Actual: <source of the read> reaches <sink callee> on None. Fix: yield* <Tag>`. `<Tag>` is the tag expression from the read, rendered verbatim. Outside a generator the fix is `<Tag>`, which is itself an effect.

**Adoption**

- R7. The rule joins the plugin's recommended set at error severity, so it turns on for every consumer of the recommended preset at the release that ships it. A consumer fixes its violations in the change that takes that release, with no baseline (SF-GATE-6). This repository's own tree is clean before the rule lands. Measured: three `serviceOption` reads, all legal, and zero prototype hits.
- R8. The rule's tests fail unless they hold at least one reported case and one passing case (SF-GATE-3).

### Key Decisions

- KD1. Flag the defect on absence, not `serviceOption`. Erasing a requirement while still depending on it is the failure. An optional read is not.
- KD2. No die-on-absence is legitimate. A required service belongs in the requirement type. An optional one gets a fallback, a skip, or a typed error.
- KD3. AST-only None-branch detection on the read's own `Option` (R2). There is no flow across functions or through a second binding, and no type checker. A destructive review measured scope-wide co-occurrence: it flagged legitimate code in vendored Effect and Alchemy, such as a `die` on the present branch or on an unrelated options check, and missed every aliased or rewritten form. The None-path version had no false positive on the same corpora.
- KD4. One rule. `Effect.ignore` letting defects through, and handlers that run without a service their context never held, are not syntactic `serviceOption` defects, so lint is not the instrument for them.

### Acceptance Examples

- AE1 (R1, R2). Reported: `const f = <A>(e: Effect.Effect<A>) => Effect.flatMap(Effect.serviceOption(T), Option.match({ onNone: () => Effect.die(x), onSome: (t) => Effect.provideService(e, T, t) }))`.
- AE2 (R2). Reported: `export const runId = Effect.flatMap(Effect.serviceOption(W), Option.match({ onNone: () => Effect.die('m'), onSome: (w) => Effect.succeed(w.id) }))` at module scope.
- AE3 (R1). Reported: `Effect.map(Effect.serviceOption(T), Option.getOrThrow)`.
- AE4 (R4). Passes: `Option.getOrElse(yield* Effect.serviceOption(Stage), () => 'runtime')`.
- AE5 (R4). Passes: `Effect.serviceOption(V).pipe(Effect.flatMap(Effect.fromOption(() => new Unavailable())))`.
- AE6 (R3). Renaming AE1's function or moving it to another file does not change the verdict.
- AE7 (R2). Passes: `const p = yield* Effect.serviceOption(I); if (Option.isSome(p) && selfAwait(p.value)) return yield* Effect.die('cannot await itself')`, where the defect is on the present branch.
- AE8 (R2). Reported: `const v = yield* Effect.serviceOption(T); if (Option.isNone(v)) return yield* Effect.die('m')`.
- AE9 (R2, KD2). Reported: `if (Option.isNone(v)) { if (!allowUnwired) return yield* Effect.die('m'); return fallback }`.
- AE10 (R1, R3). Reported: `import { die } from 'effect/Cause'`, then `Effect.flatMap(Effect.serviceOption(T), Option.match({ onNone: () => Effect.failCause(die('m')), onSome: Effect.succeed }))`.

### Scope Boundaries

- **Known gap, documented in the rule's README:** a module-level stub that dies indirectly escapes the rule. Example: a `makeUnsafe` service object whose methods call a separate `die` helper, returned from the absent branch of a read in another function. Catching it would take transitive binding analysis (KD3).
- **Known misses (syntax cannot follow them):** an `Option` returned from a helper and crashed by its caller; absence mapped to `undefined` (or through `Option.map` or `getOrUndefined`) and then crashed; `Effect.orDie` wrapped around the read rather than after it. Consumers catch these with typed entry points and an invocation-boundary test, not with this rule.
- **Out:** a type-level replacement for `serviceOption`. Effect owns that signature.
- **Deferred to consumers:** each consumer fixes its own violations before enabling the rule (R7).

### Outstanding Questions

None. The engine-author case and guarded defects in the None branch are settled in R5 and R2.

### Sources

- `packages/oxlint-plugin/AGENTS.md` (OP-D1, plugin boundaries).
- `repos/constitution/GRADERS.md` (SF-GATE-1, SF-GATE-3, SF-GATE-4, SF-GATE-6).
- `packages/oxlint-plugin/oxlint-plugin-effect-platform` (the home plugin) and `packages/oxlint-plugin/import-origin` (the shared resolver).
