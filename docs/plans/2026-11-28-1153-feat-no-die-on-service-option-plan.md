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

**Objective:** A direct defect on a missing service fails lint before merge. If code reads a service optionally and dies when it is absent, lint fails before merge. The fix is one of two shapes: put the dependency back in the requirement type, where the compiler checks it, or turn absence into a typed failure the caller must handle. Indirect escapes, such as a module-level stub that dies, stay with typed entry points and boundary tests (Scope Boundaries).

**Product authority:** the maintainer's request to stop optional service reads from being used as an escape hatch while keeping them for legitimate optional services. A cross-model design review settled the rule's shape, recorded under Key Decisions.

**Means:** one AST rule in `oxlint-plugin-effect-platform` that follows each `Effect.serviceOption` read to its own None branch and reports a defect sink there (KD3, KTD1).

**Open blockers:** none.

**Stop conditions:** stop and report if the vendored Effect (`repos/effect`, effect@4.1.7) no longer exports `Effect.serviceOption`, `Effect.fromOption`, `Option.match`, `Option.getOrElse`, `Option.getOrThrowWith` or `Cause.die` under those names, or if the rule reports any existing read in this repository (R7 says the tree is clean; a hit means the detector or the measurement is wrong).

**Execution profile:** one pull request, four units in order U1 → U4. The implementer finishes it through local verification; the lead ships it.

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
  - the branch of a conditional or `if` that runs when the read is None: the consequent of `Option.isNone(v)` or `!Option.isSome(v)`, the alternate of `Option.isSome(v)` or `!Option.isNone(v)`, and the statements after a narrowing `if` in the same block whenever its None side can fall through

  The read reaches those through `Effect.map` (handlers return plain values), through `Effect.flatMap` (handlers return effects), through `const v = yield* serviceOption(T)` in the same function, or inline as `yield* serviceOption(T)` in the argument. A defect counts when any path through the None branch reaches it, including behind a further condition (KD2). A defect reachable only when the read is Some, or elsewhere in the same function, does not count.
- R3. The rule judges what the code does, never names or paths. Namespace, aliased and named imports from `effect`, `effect/Effect`, `effect/Option` and `effect/Cause` resolve to the same calls, through the shared `import-origin` resolver the plugin already uses (SF-GATE-4).

**What stays legal**

- R4. An optional read whose absent branch returns a fallback, skips the work, or fails with a typed error (`Effect.fail`, `Effect.fromOption(() => new E())`) passes with no annotation.
- R5. There is no sanctioned escape hatch: no allowlist, no disable comment, no warning level (SF-GATE-6). A dependency that must be present goes back into the requirement type with `yield* Tag`. This holds for code implementing a framework interface that fixes its requirement type, such as an engine implementing `WorkflowEngine.Encoded`: it takes the per-run value as a construction argument or keys it by the execution's own identifier.

**Diagnostic**

- R6. The rule is `effect-platform/no-die-on-service-option`. Its message follows OP-D1 in one line: `A defect on a missing service is forbidden. Expected: <Tag> in the requirement type, or a fallback, a skip or Effect.fail on None. Actual: <source of the read> reaches <sink callee> on None. Fix: yield* <Tag>.` `<Tag>` is the tag expression from the read, with whitespace collapsed. Where the read is not directly yielded, the fix is `<Tag>`, which is itself an effect.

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

## Planning Contract

### Key Technical Decisions

- KTD1. **Read, then branch, then sink.** The rule visits `CallExpression`s whose callee resolves through `resolveImportOrigin` plus `effectModulePath` (both from `@systemfsoftware/oxlint-import-origin`) to `Effect/serviceOption`. For each read it finds the read's None branch (R2) and walks that branch's subtree for a sink (R1). The walk stops at a nested function boundary, so a fallback object whose methods die is not a None-branch defect; the exceptions are a generator passed to `Effect.gen` (one- or two-argument form), which runs as part of the branch, and an `Effect.fn(…)` generator when the `Effect.fn` value is itself the consumer handler or is invoked in the None branch; an `Effect.fn` stored as a property of a returned fallback object obeys the same boundary as any other method. It reports once per read, at the read, naming the first sink found. The walk does not follow a call to a named function or a second binding (KD3).
- KTD2. **Three ways a read reaches its Option.** (a) Mapped: the read is the subject of `Effect.map`, `Effect.flatMap` or `Effect.andThen`, data-first `Effect.flatMap(read, h)`, data-last `Effect.flatMap(h)(read)`, or the first mapper step of `read.pipe(…)`, `Effect.pipe(read, …)` or `Function.pipe(read, …)` / `pipe(read, …)` from `effect/Function`. The handler `h` is an Option consumer: an `Option.match({ onNone })`, `Option.getOrElse(f)`, `Option.getOrThrow*` or `Effect.fromOption` value, or a function whose first parameter becomes the Option binding handled as in (b). (b) Bound: `const v = yield* read` inside a generator; every reference to `v` in the same function is checked for the R2 forms. (c) Inline: `yield* read` written directly as the Option argument of a consumer, data-first `Option.match(yield* read, …)`, data-last `Option.match(…)(yield* read)`, or `(yield* read).pipe(Option.match(…))`. (d) Stored: `const r = Effect.serviceOption(T)` in the same function; each reference to `r` is treated as the read itself under (a)–(c). Only `const` bindings in the same function are followed; anything else is out of scope (Known misses).
- KTD3. **Sinks resolve by origin, not spelling.** `Effect/die`; `Effect/failCause` whose argument is a call to `Cause/die`; a `ThrowStatement`; `Option/getOrThrow` and `Option/getOrThrowWith` (as the consumer itself, R2); `Effect/orDie` whose subject is any `Effect.fromOption` form applied to the read: bare `Effect.fromOption`, data-last `Effect.fromOption(onNone)`, or data-first `Effect.fromOption(v)` / `Effect.fromOption(v, onNone)`, reached through any KTD2 mapper or pipe or called on a bound `v` or inline `yield* read` (for example `Effect.orDie(Effect.flatMap(read, Effect.fromOption(() => new E())))`, `read.pipe(Effect.flatMap(Effect.fromOption), Effect.orDie)`, `Effect.fromOption(v).pipe(Effect.orDie)`). A typed `onNone` does not save it: `orDie` turns that failure into a defect. Every `Effect.fromOption` form not wrapped in `Effect.orDie` is a typed failure and never a sink (R4).
- KTD4. **Narrowing forms for the bound case.** A conditional or `if` whose test is `Option.isNone(v)`, `!Option.isSome(v)`, `Option.isSome(v)`, `!Option.isNone(v)`, or a `&&` chain whose left-most operand is one of those. The None side is the consequent for the first two and the alternate for the last two. Following any `if` that narrows `v`, the remaining statements in the enclosing block remain reachable on None unless the None-side branch exists and definitely exits (every path ends in `return` or `throw`). The walk through those remaining statements stops at the first statement that definitely exits, including a subsequent `if (Option.isNone(v))` whose consequent definitely exits. A `&&` chain led by `Option.isSome(v)` makes its consequent a Some-only path (AE7). `v._tag === 'None'` narrowing is out of scope.
- KTD5. **Message per OP-D1.** One `messages` entry in the rule's `.config.ts`: `A defect on a missing service is forbidden. Expected: {{tag}} in the requirement type, or a fallback, a skip or Effect.fail on None. Actual: {{read}} reaches {{sink}} on None. Fix: {{fix}}.`, where `{{tag}}` is the read's argument source text, `{{read}}` the read's source text, `{{sink}}` the sink callee's source text (or `throw`), each with whitespace runs collapsed to one space so the message stays one line, and `{{fix}}` is `yield* <tag>` when the read's parent is a `YieldExpression` and `<tag>` otherwise. R6's text gains the same trailing period. The registered key is `@systemfsoftware/oxlint-plugin-effect-platform/no-die-on-service-option`, through the plugin's existing `rule()` helper; R6's `effect-platform/` prefix is the display shorthand.
- KTD6. **Follow the plugin's own layout.** One `src/rules/no-die-on-service-option.ts` (visitor, `defineRule` from `@oxlint/plugins`), one `src/rules/no-die-on-service-option.config.ts` (meta, messages, the origin-path sets for sources, consumers and sinks), one RuleTester suite under `src/rules/__tests__/`, as the ten existing rules do. `runtime-construction-placement.ts` is the reference for resolving receivers through `resolveImportOrigin`.

### Assumptions

- The three existing `serviceOption` reads (`packages/sim/conformance-spec/src/Conformance/released.ts`, `packages/runner/vitest/src/integration.ts`, `packages/runner/vitest/src/internal/property/engine.ts`) stay legal under the detector; U4 proves it by running lint over the tree.
- The plugin's version is 2.2.0. The changeset bump is decided by `.changeset/README.md` and review when U4 runs `pnpm change` (adding an error-level rule to the recommended preset can fail a consumer's lint).

## Implementation Units

### U1. Rule contract and origin sets

- **Goal:** the rule's meta, message and the origin-path vocabulary exist as data.
- **Requirements:** R1, R3, R6.
- **Files:** `packages/oxlint-plugin/oxlint-plugin-effect-platform/src/rules/no-die-on-service-option.config.ts` (new).
- **Approach:** export `meta` (type `problem`, empty `schema`, one message per KTD5) and read-only sets of `effectModulePath` values: the source (`Effect/serviceOption`), the mappers (`Effect/map`, `Effect/flatMap`, `Effect/andThen`), the pipes (`Effect/pipe`, `Function/pipe`), the consumers (`Option/match`, `Option/getOrElse`, `Option/getOrThrow`, `Option/getOrThrowWith`, `Effect/fromOption`), the narrowers (`Option/isNone`, `Option/isSome`) and the sinks (`Effect/die`, `Effect/failCause` with `Cause/die`, `Effect/orDie`). Confirm each name against `repos/effect/packages/effect/src/{Effect,Option,Cause}.ts`.
- **Test scenarios:** covered through U3.
- **Verification:** `pnpm --filter @systemfsoftware/oxlint-plugin-effect-platform typecheck` passes.

### U2. Detector

- **Goal:** the visitor reports a read whose None branch reaches a sink, and nothing else.
- **Requirements:** R1, R2, R3, R4, R5, R6; KD1–KD3.
- **Dependencies:** U1.
- **Files:** `packages/oxlint-plugin/oxlint-plugin-effect-platform/src/rules/no-die-on-service-option.ts` (new).
- **Approach:** KTD1–KTD4. Resolve every callee through the shared resolver with `context.sourceCode.getScope`, so namespace, named, aliased and `effect/Effect`-style imports agree (R3) and a shadowed local named `Effect` never matches. Handlers may have expression or block bodies. No options, no allowlist, no exemption by path or file name (R5).
- **Test scenarios:** covered through U3.
- **Verification:** U3's suite passes.

### U3. RuleTester suite

- **Goal:** every acceptance example and import form is pinned.
- **Requirements:** R1–R4, R6, R8; AE1–AE10.
- **Dependencies:** U2.
- **Files:** `packages/oxlint-plugin/oxlint-plugin-effect-platform/src/rules/__tests__/no-die-on-service-option.test.ts` (new).
- **Approach:** the RuleTester setup `no-logging-in-catch.test.ts` uses, with `Should_<Report|Pass>_When_<Condition>` names.
- **Test scenarios:**
  - Invalid: AE1, AE2, AE3, AE8, AE9, AE10; a `throw` in an `onNone` block body; `Option.getOrThrowWith(yield* Effect.serviceOption(T), () => …)` inline; an `Option.getOrElse` fallback that dies via `Effect.flatMap(read, (o) => Option.getOrElse(o, () => Effect.die('m')))`; the `.pipe(Effect.flatMap(Effect.fromOption), Effect.orDie)` form; the same AE1 code under `import * as Effect from 'effect/Effect'` and under `import { Effect as E } from 'effect'`; the statements-after-`if (Option.isSome(v)) return` form; AE1 with `Effect.andThen`; AE1 with the read stored in `const r = Effect.serviceOption(T)` first; `Effect.pipe(read, Effect.flatMap(Option.match({ onNone: () => Effect.die('m'), … })))`; `Option.match({ onNone: () => Effect.die('m'), … })(yield* read)`; `Effect.orDie(Effect.flatMap(read, Effect.fromOption(() => new E())))`; `Effect.fromOption(v).pipe(Effect.orDie)` on a bound `v`; `onNone: () => Effect.gen(function* () { yield* Effect.die('m') })`; a read spanning several lines whose message stays one line; `if (Option.isSome(v)) { if (fast) return x }` followed by `Effect.die` (None falls through to the die); `if (Option.isNone(v)) { yield* Effect.logWarning('missing') }` followed by `yield* Effect.die('m')` (a non-exiting None branch falling through to a sink); `onNone: Effect.fn(function* () { yield* Effect.die('m') })`. At least one invalid case asserts the full message text, including the `yield* <Tag>` fix inside a generator and the `<Tag>` fix outside one.
  - Valid: AE4, AE5, AE7; a fallback via `Option.match({ onNone: () => Effect.succeed(d) })`; a skip via `Effect.void` on None; `Effect.die` reachable only in `onSome`; `Effect.die` elsewhere in the same function unrelated to the read; a local function named `serviceOption` or a shadowed `Effect` binding; `yield* Tag` with a `die` in unrelated code; `onNone: () => Effect.succeed({ op: () => Effect.die('x') })` (a fallback whose method dies); `if (Option.isNone(v)) return fallback` followed by `Effect.die` (the walk stops at the None-side exit).
  - AE6 holds by construction (no name or path input); one case renames AE1's enclosing function to prove the verdict does not move.
- **Verification:** `pnpm --filter @systemfsoftware/oxlint-plugin-effect-platform test` passes with the new suite holding at least one valid and one invalid case (R8).

### U4. Adoption, docs and release intent

- **Goal:** the rule ships on in the recommended preset, documented, with this tree clean.
- **Requirements:** R6, R7; Scope Boundaries.
- **Dependencies:** U3.
- **Files:** `packages/oxlint-plugin/oxlint-plugin-effect-platform/src/index.ts`, `packages/oxlint-plugin/oxlint-plugin-effect-platform/README.md`, one new `.changeset/*.md` via `pnpm change`.
- **Approach:** register `'no-die-on-service-option'` in `rules` and `recommendedRules` at `'error'`. Add a README Rules row and a "What the service-option rule leaves alone" list in the README's existing style that states the module-level stub gap and the known misses from Scope Boundaries, and the fix for a framework-fixed requirement type (R5). Write the changeset body as consumer-observable facts (REPO-R2).
- **Test scenarios:** none beyond U3; adoption is proved by the lint run below.
- **Verification:** `pnpm check:local` exits 0, which lints the whole workspace with the rule on and so proves R7's clean-tree claim.

## Verification Contract

- `pnpm --filter @systemfsoftware/oxlint-plugin-effect-platform test` — the new suite and every existing suite in the plugin pass.
- `pnpm --filter @systemfsoftware/oxlint-plugin-effect-platform typecheck` and `lint` pass.
- `pnpm check:local` exits 0 after the last edit (REPO-D1). No local mutation run (REPO-D3); CI's advisory Mutation report covers it.
- `.github/workflows/changeset-check.yml` accepts the changeset in CI.

## Definition of Done

- U1–U4 are each done by their own Verification line.
- Every AE-ID appears as a named RuleTester case or, for AE6, a rename case.
- The rule is `'error'` in `configs.recommended` and the README documents its rule row, its gap and its misses.
- No allowlist, option, disable comment or path exemption exists for the rule.
- No abandoned-attempt code, debug output or scratch fixtures remain in the diff.
