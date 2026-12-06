---
title: Bend and Boa Proved Core - Plan
type: refactor
date: 2026-12-06
topic: bend-boa-proved-core
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Bend and Boa Proved Core - Plan

## Goal Capsule

- **Objective:** Phase 1 of the proved-core rewrite starts from measured answers rather than assumptions. Boa builds and runs as first-party code in this repo. One realistic domain core written in Bend has been proved, compiled and run identically on every engine that matters. Every feasibility question that could change the endgame design has a recorded answer.
- **Means:** Phase 0 of the endgame architecture described in the Product Contract. That covers:
  - a pinned toolchain;
  - a Cargo workspace holding Boa under `crates/`;
  - Bend vendored under `repos/`;
  - a cell inventory;
  - two spikes: a Boa engine audit and a Bend output audit;
  - decision records;
  - a go or no-go on Phase 1.
- **Product authority:** This plan owns Phase 0 only. The endgame (Phases 1–3) is the fixed target that Phase 0 serves. Its decisions are recorded under Key Decisions, but it is not active scope here, and each later phase is planned after Phase 0 reports.
- **Open blockers:** None. A Phase 0 answer that would change KD1–KD9 is not decided in Phase 0 or Phase 1 planning. It goes to the maintainer, per R16.

---

## Product Contract

### Summary

The library moves to the full _Domain Modeling Made Functional_ design: a proved domain core with an imperative shell that has no branches.
Bend holds every domain type, rule, state lifecycle and workflow pipeline, with laws that are proved in the build.
The Effect shell is generated from the Bend spec, so the only hand-written TypeScript is straight-line I/O adapters, presentation formatters and the composition root.
Boa, a JavaScript engine written in Rust, becomes first-party code under `crates/`. Every compiled core must pass its build gates before it ships, and every recorded production step replays in it. It is not part of the shipped runtime.
This plan delivers Phase 0, which proves the foundations and answers the open feasibility questions.

### Problem Frame

The repo follows Bernhardt's functional core and imperative shell, Seemann's impureim sandwich, and Wlaschin's dependency rejection. In practice it caps both halves.
`CONCEPTS.md` defines a Workflow as "a pure decision function with cyclomatic complexity 1", and the write phase is straight-line too. So real domain branching has no designated home and ends up in schema operations.
`docs/plans/2026-09-23-0601-refactor-cell-schema-edges-plan.md` deleted `Workflow.andThen` because the DMMF design rules out workflow-to-workflow composition. DMMF rules out coupling _across_ bounded contexts, not composing typed steps _within_ one workflow, so the steps of a DMMF pipeline have nowhere to go.

Correctness of decisions currently rests on about 17,800 lines of custom oxlint AST rules plus a 100% mutation score. The rules break at aliasing, re-exports and `require` member edge cases, and each one patched is one more rule to maintain. None of them makes an illegal state impossible to write; they only report one after it has been written.

### Key Decisions

- KD1. **Bend is the only source of domain types, invariants, state lifecycles and workflow pipelines. No TypeScript-authored decision is a supported endgame path.** A proof covers every input, which tests and lint rules cannot. Governs R10, R11, R12. (session-settled: user-approved — chosen over TypeScript decisions checked against a Bend reference model by parity tests: two implementations drift, and parity testing samples inputs rather than proving them)
- KD2. **The complexity cap belongs on the shell, and it is 1. The core carries the domain's full complexity as small total steps composed into pipelines.** This is the DMMF shape. Within a workflow, step composition is allowed again, and a workflow returns its decision or a list of domain events. (session-settled: user-approved — chosen over capping the core at cyclomatic complexity 1 and the hand-written shell at 2: the core cap leaves domain branching with no home, and generated shells leave no hand-written branch to permit)
- KD3. **The Effect shell is generated from `SPEC.bend` plus a per-cell manifest.** Hand-written TypeScript is limited to one straight-line adapter per I/O call, pure presentation formatters, and the composition root. Formatters stay in TypeScript because presentation is not a domain decision: DMMF puts it at the edge, and a proof about text layout protects no domain invariant. Governs R13. (session-settled: user-approved — chosen over hand-written Effect shells capped at complexity 2: generated control flow cannot drift from the spec)
- KD4. **Boa is required in the build, CI and replay pipeline, and absent from the production runtime.** Production runs the gated `core.mjs` bytes directly on the host engine. Four build gates stand in for a runtime sandbox:
  1. A closed pure-JavaScript subset check, in two profiles: a strict Bend-output profile for cores and a pure-JavaScript profile for formatters.
  2. A differential run of the core on Bend native, Boa native, Boa WASM and Node.
  3. Tests run in an empty realm.
  4. A fuel and memory profile on inputs of the largest size the schema allows.

  Governs R7, R8, R9, R12. (session-settled: user-directed — chosen over Boa as the mandatory runtime engine for every decision, and over Boa as an optional package: the gates cover every runtime guarantee except preempting a slow step, and schema size caps plus gate 4 contain that)
- KD5. **Boa's source is first-party code under `crates/` in a root Cargo workspace. Only the Rust layout follows `systemfsoftware/comment-checker`; npm packages stay under `packages/` per REPO-S5.** This deliberately overrides SF-SHP-8's "never fork a dependency" for Boa: owning the engine makes fuel metering, allocation caps and a stripped realm ordinary first-party edits instead of patches across a vendor boundary. Governs R3, R4, R5, R6. (session-settled: user-directed — chosen over vendoring Boa read-only under `repos/` and over a thin runner crate depending on upstream)
- KD6. **Boa's base is public upstream `boa-dev/boa` (MIT). WebAssembly is an allowed target, and Boa ships both a native build and a WASM build.** A public MIT library must build from public source. Governs R4, R5. (session-settled: user-directed — chosen over basing the engine on a non-public build)
- KD7. **The library's requirements come only from its own contract.** No consumer's host constraints shape them. (session-settled: user-directed — chosen over designing around specific consumer hosts)
- KD8. **The endgame loads no code at runtime.** Every decision and formatter is compiled ahead of time and gated. Runtime-sandboxed policy cells are not part of the library.
- KD9. **`SPEC.bend` and `LAWS.bend` are what people review.** They change in their own PR, separate from the `main.bend` and `PROOF.bend` that satisfy them, so an implementation change cannot weaken a law to make a proof pass. Governs R11.

### Requirements

**Toolchain and workspace**

- R1. The repo's Nix dev shell pins everything Phase 0 needs: `bend` v2.0.40, a stable Rust toolchain with the native and `wasm32-unknown-unknown` targets, and `wasm-bindgen-cli`. `rust-toolchain.toml` and the dev shell agree on the Rust version.
- R2. `AGENTS.md` lists `crates/` and `spikes/` in its Directory Map, classes both as Editable, and extends REPO-O1 ownership to `crates/`.
- R3. The repo has a root Cargo workspace over `crates/*`, with a committed `Cargo.lock`. It follows `systemfsoftware/comment-checker`'s root `Cargo.toml`, `rust-toolchain.toml` and `crates/<name>` layout, and nothing else from that repo.
- R4. Boa's parsing and execution crates enter `crates/` as first-party code from the upstream `v0.22` tag, keeping upstream's MIT license.
  - `boa_icu_provider` comes in at first, so R7 can compare a build without `Intl` against a UTC-only build.
  - Crates that only provide host or Web APIs (`boa_runtime`, `boa_wintertc`) are left out, as are the upstream CLI, fuzzers and benchmarks.
- R5. Raw `cargo` builds of the Boa engine pass for both the native and `wasm32-unknown-unknown` targets, and the PR records the commands and their output.
- R6. The Boa build check joins the repo's checks in its own PR that holds nothing else, per SF-GATE-5.
  - It runs as a merge-queue workload named in Mergify's `merge_conditions`, per the queue-only CI rule.
  - It enters `pnpm check:local` only if it fits that command's fast static budget.
  - The PR records the check failing on a broken build and passing on the clean tree.
- R7. Bend v2.0.40 (`bendlang/bend`, Apache-2.0) is vendored read-only under `repos/` through `subtrees.toml`, so Bend questions are answered from vendored source per REPO-W4.

**Boa engine audit**

The audit runs every check on both the native and the WASM build, and commits its report under `docs/`.

- R8. For each capability below, the audit records either a self-test passing on both builds, or a named missing hook with its size (crates and modules touched, rough line count, PR count):
  - a bytecode budget that stops execution with a typed error and counts identically across repeated runs and across native and WASM;
  - a readout of fuel used and peak allocation, which gate 4 needs;
  - a cap on allocations;
  - a cap on call-stack depth that stops with a typed error, never a host stack overflow or a WASM trap;
  - a realm with no host globals, clock or randomness;
  - a build without `Intl`, and a UTC-only build.
- R9. Where the hooks exist, self-tests on both builds show that each of these ends in a typed error, never a hang, a host crash or a WASM trap:
  - `Date.now()`, a zero-argument `new Date()`, `Math.random()`;
  - `Function(...)`, `eval(...)`, `Intl`;
  - a `globalThis` escape and enumeration of host globals;
  - an infinite loop, unbounded recursion, and an allocation blowup.

**Bend output audit**

The audit commits its report under `docs/`.

- R10. One realistic stateful domain core passes `bend PROOF.bend --verdict`. It has:
  - constrained types;
  - a state-per-type lifecycle;
  - a `Result` pipeline of at least three steps;
  - a 64-bit timestamp;
  - a list field and a string field.

  Its laws are universally quantified, and they include: illegal transitions cannot happen, the lifecycle preserves its invariants, and at least one law over the 64-bit timestamp.
- R11. That core keeps `SPEC.bend` and `LAWS.bend` in files separate from `main.bend` and `PROOF.bend`. The audit records whether Bend 2.0.40 allows that split without implementation details leaking into `SPEC.bend`, which KD9 depends on.
- R12. The core compiles to both `.mjs` and native. The audit records, from Bend's JavaScript emitter in `repos/` cross-checked against the core's output:
  - the full set of JavaScript constructs and intrinsics Bend can emit, which defines gate 1's core profile;
  - whether the `.mjs` recurses on the JavaScript stack or uses a trampoline;
  - whether the `Nat` representation and the in-place array behaviour in Dependencies / Assumptions hold.
- R13. The audit records whether Bend exposes enough typed metadata to generate branded TypeScript declarations, Effect Schema codecs and the shell without writing a custom Bend parser or type checker, through its type listing, its BendTT output or another supported surface. KD3 depends on this.
- R14. A seeded set of at least 1,000 generated inputs runs the core on Bend native, Boa native, Boa WASM and Node.
  - The inputs include boundary values, including 64-bit timestamps above `Number.MAX_SAFE_INTEGER`.
  - Outputs are compared in one canonical encoding.
  - The audit passes only with zero divergences. Any divergence is recorded with its input and triggers R16.

**Inventory, decisions and the Phase 1 decision**

- R15. A committed inventory under `docs/` lists every `Workflow.make`, `Sandwich.named`, `Sandwich.writer` and cell in `packages/`, `omp/` and `agent-plugins/`. Each entry gives its package, cell kind, whether it is stateful, its decision branch count, its I/O adapters, its formatters and its property-test count.
- R16. Phase 0 ends with a committed decision record under `docs/` that gives a go or no-go on Phase 1 against these criteria:
  - A missing Boa hook from R8 is a go only if it fits in one PR.
  - Stack recursion in Bend's `.mjs` (R12) is a go only if R8's depth cap contains it.
  - A 64-bit timestamp law that cannot be proved (R10) is a no-go for KD1 as written.
  - An R11 split that leaks implementation into `SPEC.bend` is a no-go for KD9 as written.
  - An R13 answer that needs a custom Bend parser is a no-go for KD3 as written.
  - Any divergence in R14 is a no-go until explained.

  A no-go that would change KD1–KD9 goes to the maintainer. It is never rewritten during planning.
- R17. Decision records under `docs/`, grounded in R8–R14's evidence, each compare at least two alternatives per REPO-W8, covering:
  - Bend as the only domain language;
  - first-party Boa against using Boa as a dependency;
  - Boa's place in the pipeline;
  - generated against hand-written shells.

**Spike code**

- R18. Spike harness code (the Bend core, the differential runner and the audit tests) lives under `spikes/`. That location is outside the pnpm and Cargo published package sets and outside the production lint presets. R16's decision record says, for each spike, whether its code is promoted in Phase 1 or deleted.

### Key Flows

- F1. A domain change in the endgame, which Phase 0 de-risks
  - **Steps:**
    1. A reviewer approves a `SPEC.bend` and `LAWS.bend` change in its own PR.
    2. An agent writes `main.bend` and `PROOF.bend` until `bend PROOF.bend --verdict` passes.
    3. The generator emits `core.mjs`, branded declarations, Effect Schema codecs and the shell.
    4. The four build gates run against Boa.
    5. The package ships with no Boa in it.
    6. Production steps are recorded, and any one of them replays in Boa.
  - **Covered by:** KD3, KD4, KD9. Phase 0 proves the feasibility of steps 1–4 and 6 with R8–R14.

```mermaid
flowchart LR
  SPEC["SPEC.bend + LAWS.bend<br/>(reviewed)"] --> IMPL["main.bend + PROOF.bend<br/>(agent, proof-gated)"]
  IMPL --> GEN["generator: core.mjs, branded .d.mts,<br/>Effect Schema codecs, shell"]
  GEN --> GATES["Boa gates: JS subset, differential,<br/>empty realm, max-size fuel and memory"]
  GATES --> SHIP["shipped package<br/>(no Boa at runtime)"]
  SHIP --> LOG["recorded step"] --> REPLAY["offline replay in Boa"]
```

### Success Criteria

- A planner can write Phase 1 without guessing whether Boa supports:
  - a step budget;
  - a readout of fuel and allocation;
  - an allocation cap and a stack cap;
  - a stripped realm;
  - a build without `Intl`.

  The same planner also needn't guess how Bend's `.mjs` behaves on the stack, or whether the generator can read Bend's types.
- Gate 1's core profile can be written straight from R12's recorded emitter grammar.

<!-- ce-section: work-relationships -->

### How This Work Fits Together

This plan covers Phase 0. The later phases below are the current understanding, not a committed roadmap.

- Phase 1: build the stack. **Depends on** R16's go decision.
  - A gate engine over Boa, with a native command-line tool and a WASM npm package for development, CI and replay.
  - Proved primitives in Bend: 64-bit integers, timestamps, fixed-point values and shared lemmas.
  - The generator: proof, then `core.mjs`, branded declarations, Effect Schema codecs, the generated shell, type tests and the four gates.
  - `effect-cell-types` rebuilt in place, with:
    - `Sandwich.named`;
    - `Sandwich.stateful`: state, command and time in; next state and a list of events out; versioned state with proved upcasters;
    - `Sandwich.writer`;
    - a pluggable step ledger;
    - the existing handle, scope and combinator model.
  - The cell-architecture pack rewritten for the new canon.
- Phase 2: proving slices. **Depends on** Phase 1.
  - One complete DMMF bounded context inside `effect-cell-types`, with recorded steps replayed in Boa.
  - The first real package, chosen from R15's inventory.
- Phase 3: cutover. **Depends on** Phase 2.
  - Every remaining cell moves to the new stack, then `Workflow.make` is removed.
  - The custom AST lint rules are deleted in their own PR, because they are a check surface.
- **Shares** `docs/plans/2026-11-15-2027-feat-cell-types-writer-shape-plan.md`'s surface. Its U1 (`Sandwich.writer`) carries into the endgame. Its U2 and U3 stand under that plan's own authority until the maintainer rules on them.

### Scope Boundaries

**Deferred to later phases**

- The gate engine package, the generator, the Bend primitives, and rebuilding `effect-cell-types`.
- The four gates as enforced CI checks, beyond the spike runs in R8–R14.
- The step ledger and production replay.
- Changing any public API of `effect-cell-types`, and deleting any lint rule.
- Proved cost bounds in Bend. This stays a sequenced gap, not a dropped goal: gate 4's worst-case profile is the Phase 1 mechanism, and proved bounds replace it once Bend can carry the arithmetic.

**Outside this library's identity**

- TypeScript-authored domain decisions as a supported path, per KD1.
- Loading or evaluating code at runtime, per KD8.
- Running Boa in the production runtime, including an opt-in runtime adapter, per KD4.

### Dependencies / Assumptions

- Bend v2.0.40 exists upstream at `bendlang/bend` (public, Apache-2.0, tag `v2.0.40`). Its CLI builds "a binary, or C, JS, .mjs or BendTT by extension" and has no WASM or TypeScript-declaration output. Bend is not in `flake.nix` today.
- Boa upstream `boa-dev/boa` is MIT, at release v0.22 (2026-08-28), with core crates `ast`, `engine`, `gc`, `icu_provider`, `interner`, `macros`, `parser`, `runtime`, `string` and `wintertc`. Upstream support for a step budget, allocation caps and determinism is unverified, and R8 answers it.
- Two claims from Bend's guide are assumed until R12 checks them against source:
  - Bend's kernel represents `Nat` literals in unary, so runtime numbers use fixed-width types.
  - Bend's JavaScript FFI passes arrays without copying and updates the caller's array in place, so codecs must copy arrays at the boundary.
- This repo has no `Cargo.toml` and no `crates/` today. CI runs only on the merge-queue draft, gated by Mergify's `merge_conditions`.

### Outstanding Questions

**Deferred to Planning**

- The PR split. The requirements review proposed seven PRs in four waves:
  - Wave 1: the Bend subtree (R7); the inventory (R15); the toolchain, workspace and Boa import (R1–R5).
  - Wave 2: the Boa check PR (R6); the engine audit (R8–R9); the Bend output and differential audit (R10–R14, R18).
  - Wave 3: the decision records and the Phase 1 go or no-go (R16–R17).
- Whether Bend's `$` variant tag is kept in generated TypeScript, with mapping to Effect's `_tag` only at the codec boundary.
- Exact paths under `docs/` for the two audit reports, the inventory and the decision records.

### Sources / Research

- `CONCEPTS.md`: the Workflow definition with cyclomatic complexity 1, and the five-phase Sandwich.
- `compound-packs/cell-architecture/`. The endgame keeps the handle, scope and presentation rules: (pack: cell-architecture, handles-are-scoped-values.md), (pack: cell-architecture, handle-records-hold-data-and-hide-their-driver.md), (pack: cell-architecture, scopes-close-at-the-run-edge.md), (pack: cell-architecture, presentation-is-a-formatter-the-write-phase-calls.md).
- `docs/plans/2026-09-23-0601-refactor-cell-schema-edges-plan.md`: the deletion of `Workflow.andThen`, and DMMF's `Command -> Result<Event, Error>`.
- `docs/plans/2026-11-15-2027-feat-cell-types-writer-shape-plan.md`: `Sandwich.writer`, and the in-flight U2 and U3.
- `packages/oxlint-plugin/`: the custom AST rules, about 17,800 lines of rule source.
- `repos/constitution/CODING_STANDARDS.md`: SF-SHP-8 (never fork a dependency, which KD5 overrides for Boa) and SF-GATE-5 (a check changes only in its own PR).
- `systemfsoftware/comment-checker`: root `Cargo.toml` with `members = ["crates/*"]`, `rust-toolchain.toml`, and `crates/<name>`.
- Scott Wlaschin, _Domain Modeling Made Functional_, and "Designing with types"; Mark Seemann, "Impureim sandwich"; Gary Bernhardt, "Functional Core, Imperative Shell".
- `bend guide` (Bend 2.0.40), on laws, proofs, quantities, the JavaScript FFI and the CLI.
