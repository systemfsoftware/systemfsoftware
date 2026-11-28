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

Add one rule to `oxlint-plugin-effect-platform`. It flags `Effect.serviceOption` used in the same scope as a defect sink. Optional reads that fall back, skip, or fail with a typed error stay legal with no annotation.

### Problem Frame

`Effect.serviceOption(Tag)` removes `Tag` from the requirement type. That is right when absence is a real branch. When the absent branch dies instead, the program tells the compiler it does not need `Tag` but still cannot run without it. Typecheck and lint both pass, and the first missing provision shows up as a production defect.

A downstream incident had exactly this shape. A refactor replaced a typed engine argument with a helper that read the engine optionally and died on absence. Request handlers ran in a context that never held the engine. Typecheck and lint passed, and every request that started a durable workflow died.

A blanket ban on `serviceOption` would have caught it. It would also fail the many legitimate reads: services present at deploy time but not at runtime, optional test fakes, optional telemetry, and per-request guards that fail closed with a typed error. The ban would then grow an allowlist, which this repository's law forbids.

### Requirements

**What fails**

- R1. `Effect.serviceOption` fails lint when a defect sink appears in the same scope unit. The sinks are `Effect.die`, `Effect.dieMessage`, `Effect.dieSync`, `Option.getOrThrow` and `Option.getOrThrowWith`, as member calls or as named imports.
- R2. The scope unit is the innermost enclosing function (declaration, expression or arrow), including its nested callbacks. When the read sits at module scope, the unit is its enclosing top-level statement.
- R3. The rule judges what the code does, never names or paths. The tag, any helper's name and the file location play no part (SF-GATE-4).

**What stays legal**

- R4. An optional read whose absent branch returns a fallback, skips the work, or fails with a typed error (`Effect.fail`, `Effect.fromOption(() => new E())`) passes with no annotation.
- R5. There is no sanctioned escape hatch: no allowlist, no disable comment, no warning level (SF-GATE-6). A dependency that must be present goes back into the requirement type with `yield* Tag`.

**Diagnostic**

- R6. The message follows OP-D1 in one line: `Converting Effect.serviceOption None into a defect is forbidden. Expected: require the service in R or handle None with a fallback, no-op, or typed Effect.fail. Actual: <the serviceOption call and the sink found>. Fix: yield* Tag`.

**Adoption**

- R7. The rule ships at error severity over a clean tree in this repository. A consumer enables it only after fixing its existing violations, with no baseline (SF-GATE-6).

### Key Decisions

- KD1. Flag the defect on absence, not `serviceOption`. Erasing a requirement while still depending on it is the failure. An optional read is not.
- KD2. No die-on-absence is legitimate. A required service belongs in the requirement type. An optional one gets a fallback, a skip, or a typed error.
- KD3. AST-only co-occurrence within the scope unit (R2). The rule does no dataflow across bindings and uses no type checker. Following bindings would add brittleness and still miss imported stubs.
- KD4. One rule. `Effect.ignore` letting defects through, and handlers that run without a service their context never held, are not syntactic `serviceOption` defects, so lint is not the instrument for them.

### Acceptance Examples

- AE1 (R1, R2). Reported: `const f = <A>(e: Effect.Effect<A>) => Effect.flatMap(Effect.serviceOption(T), Option.match({ onNone: () => Effect.die(x), onSome: (t) => Effect.provideService(e, T, t) }))`.
- AE2 (R2). Reported: `export const runId = Effect.flatMap(Effect.serviceOption(W), Option.match({ onNone: () => Effect.die('m'), onSome: (w) => w.id }))` at module scope.
- AE3 (R1). Reported: `Effect.map(Effect.serviceOption(T), Option.getOrThrow)`.
- AE4 (R4). Passes: `Option.getOrElse(yield* Effect.serviceOption(Stage), () => 'runtime')`.
- AE5 (R4). Passes: `Effect.serviceOption(V).pipe(Effect.flatMap(Effect.fromOption(() => new Unavailable())))`.
- AE6 (R3). Renaming AE1's function or moving it to another file does not change the verdict.

### Scope Boundaries

- **Known gap, documented in the rule's README:** a module-level stub that dies indirectly escapes the rule. Example: a `makeUnsafe` service object whose methods call a separate `die` helper, returned from the absent branch of a read in another function. Catching it would take transitive binding analysis (KD3).
- **Known trade-off:** an unrelated defect sink in the same function as a legitimate optional read is reported. The fix is to split the function.
- **Out:** a type-level replacement for `serviceOption`. Effect owns that signature.
- **Deferred to consumers:** each consumer fixes its own violations before enabling the rule (R7).

### Outstanding Questions

- Deferred to Planning: whether the shared `import-origin` resolver already resolves `effect/Effect` and `effect/Option` named imports for both sink and source, or needs extending.

### Sources

- `packages/oxlint-plugin/AGENTS.md` (OP-D1, plugin boundaries).
- `repos/constitution/GRADERS.md` (SF-GATE-1, SF-GATE-3, SF-GATE-4, SF-GATE-6).
- `packages/oxlint-plugin/oxlint-plugin-effect-platform` (the home plugin) and `packages/oxlint-plugin/import-origin` (the shared resolver).
