---
title: Proved Cell MVP - Plan
type: feat
date: 2026-12-06
topic: proved-cell-mvp
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
origin: docs/plans/2026-12-06-0134-refactor-bend-boa-proved-core-plan.md
execution: code
---

# Proved Cell MVP - Plan

## Goal Capsule

- **Objective:** A cell author can write a domain decision once in Bend, have it proved, and use it from TypeScript through the existing `Sandwich`. The decision cannot be called with an illegal value and cannot behave differently across engines. Nothing changes for any current consumer of `@systemfsoftware/effect-cell-types`.
- **Means:**
  - a new `packages/proved-cell/` family: a published runtime of shared boundary codecs and a `Workflow.make` wrapper, a private thin build driver, and an example cell wired into a `Workflow` and `Sandwich` shell for `effect-cell-types` (KTD1, KTD11);
  - a Boa-based gate under `crates/` that checks every compiled core at build time (KTD4, KTD7).
- **PR3 design decision:** after the first build of U7 tripped S3, PR3 takes Path A: a thin shell build driver, a Bend-authored case stream for the differential, and a hand-written bridge in the private example package, flagged as the one S3-bounded exception until the public Bend fork emits a typed interface (KTD8, KTD11, KTD12). Rejected: pausing PR3 until the fork emits named fields, and a TypeScript generator that parses compiled output. The proof verdict runs as its own merge-gating task and PR3's tests are scoped by KTD13.
- **Authority:**
  1. The origin plan's Key Decisions KD1–KD9 govern direction.
  2. This plan's Product Contract governs MVP scope.
  3. The KTDs govern mechanism.
- **Stop conditions:** Stop and report, without working around it, when any of these holds. A stop is a finding that would change KD1–KD9, and the decision on it belongs to the maintainer.
  - S1. A law over the 64-bit timestamp cannot be proved in Bend 2.0.40.
  - S2. `SPEC.bend` and `LAWS.bend` cannot live apart from `main.bend` and `PROOF.bend` without implementation details leaking into the spec.
  - S3. Generating declarations and codecs needs a hand-written Bend parser or a hand-maintained copy of the Bend types (KTD8). **Triggered in PR3:** Bend 2.0.40's `core.bendtt` (from `bend main.bend -o core.bendtt` in the example cell) names record fields only positionally (`SPEC_3a_Line.arms` reads `Σx0 : U32 -> Σx1 : U32 -> Σx2 : U32`), so the first U7 generator parsed BendTT text with regular expressions and recovered names by scanning the compiled `.mjs`. It is deleted; the redesign ruling closes S3 in the public Bend fork (KTD8) and allows one flagged hand-written bridge meanwhile.
  - S4. The differential run (R8) shows a divergence nobody can explain.
  - S5. Building Boa for `wasm32-unknown-unknown` needs engine edits larger than one PR.
- **Execution profile:** Three PRs.
  - PR1 vendors the Bend source tree and carries the origin plan.
  - PR2 adds the example cell's `SPEC.bend` and `LAWS.bend` with no implementation, per origin KD9, and carries this plan.
  - PR3 builds the toolchain, the Boa crates and gate, the proved-cell family and the example cell's proofs.

  Each merges after review through the merge queue.

---

## Product Contract

### Summary

New packages let a Bend-proved domain core run as an ordinary `effect-cell-types` workflow. One merge-gating test task runs the cell's proof verdict; one build command compiles the cell, gates the compiled JavaScript in Boa, and runs the core on Bend native, Boa and Node over a Bend-generated case stream. An example lifecycle cell is wired into `Workflow.make` and `Sandwich.named` through a short hand-written bridge on the runtime's codecs, the one exception S3 allows until the Bend fork emits a typed interface. `effect-cell-types` and its consumers are not touched.

### Problem Frame

The origin plan sets the endgame: Bend is the only source of domain decisions, shells are generated, and Boa gates compiled cores. Its Phase 0 answers feasibility questions with throwaway spikes, and its later phases rebuild `effect-cell-types` in place. Both paths delay the first proved decision a TypeScript caller can actually use, and rebuilding in place puts the library's two current consumers (`trace-spec` and `differential-spec`) at risk. This MVP answers the same feasibility questions by building the thinnest production path beside the existing library, so every answer arrives as working, tested code. That path's only contact with existing code is that it depends on the library.

### Key Decisions

- **The MVP ships as new packages and crates only; `effect-cell-types` is a dependency and is never edited.** Governs R1, R2. (session-settled: user-directed — chosen over rebuilding `effect-cell-types` in place as the origin plan's Phase 1 does: existing consumers must not break)
- **The MVP takes over the origin plan's Phase 0 feasibility answers, except those this plan defers.** Those answers come from production units instead of spikes. The origin's go/no-go criteria become this plan's stop conditions S1–S5, and the answers are recorded as one learning (U10). Governs R10. (session-settled: user-approved — chosen over a separate spike phase before any package work: spikes would be thrown away, and the questions are the same)
- **The MVP narrows origin KD4's gates.** Boa's WebAssembly build is proved by compiling, with no WebAssembly leg in the differential run. The fuel and memory gate uses the run limits upstream Boa already exposes. Governs R7, R8, R9. (session-settled: user-approved — chosen over all four KD4 gates in full inside the MVP: a WebAssembly leg and a fuel and memory profile need engine work and a WebAssembly runner the MVP does not otherwise need)
- **PR3 follows a prove-compile-gate pattern: Bend owns the logic, a thin shell driver builds, and TypeScript holds only codecs, adapters and the composition root.** Governs R3, R4, R7, R8, R10. (session-settled: user-directed, then design-reviewed — chosen over pausing PR3 until the Bend fork emits named fields, and over a TypeScript generator rebuilt to pass lint: the first generator was the S3 workaround)
- **PR3's tests cover only what neither the compiler nor Bend proves, and none performs host IO or uses test doubles.** The tests the first build wrote (host-IO suites that spawned binaries and wrote temporary directories, and in-memory adapter doubles) are deleted. KTD13 lists the tests PR3 adds. Governs R5, R6, R7, R10. (session-settled: user-directed — chosen over keeping the first build's tests)
- **Every TypeScript package in the family lints under `@systemfsoftware/oxlint-config-recommended`,** the preset `effect-cell-types` and eleven other production packages use; the repo has no separate "all" preset package. This departs from AGENTS.md's `all`-preset rule: no `all` preset package exists, and twelve production packages, `effect-cell-types` included, use `recommended`. (session-settled: user-directed — chosen over `oxlint-config-rule-authoring`, a preset for lint-plugin packages, which the first generator used)
- **The origin plan's other Key Decisions carry over unchanged.** That covers Bend as the only source, Boa from public upstream under `crates/` and absent at runtime, WebAssembly allowed, no runtime code loading, and `SPEC.bend` and `LAWS.bend` in their own PR. Those decisions are owned in the origin plan and not restated here.

### Requirements

**Compatibility**

- R1. `packages/effect-cell-types` has no source, export, dependency or version change. `trace-spec` and `differential-spec` build and test unchanged.
- R2. The MVP adds only new workspace packages under `packages/proved-cell/` and new Rust crates under `crates/`. No published package lists Boa or any `crates/` artifact as a runtime dependency.

**From proved Bend to TypeScript**

- R3. A cell is a directory holding `SPEC.bend`, `LAWS.bend`, `main.bend`, `PROOF.bend` and `CASES.bend`. Its proof verdict runs as its own cached test task that gates the merge and fails unless `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`. One build command compiles `main.bend`, which imports neither `LAWS.bend` nor `PROOF.bend`, to `.mjs`, gates it and runs the differential.
- R4. The build emits the compiled core as a gitignored `.mjs`. Cell authors write no TypeScript decision logic. In PR3 the example's TypeScript is a straight-line bridge (codecs composed from `proved-cell`'s, a `Workflow.make` value through `provedCell`, and `Sandwich.named` shells) and its hand-written `src/core.d.mts` are the single S3-bounded exception; the production read and write adapters live separately in `src/adapters.ts` as ordinary shell code. Generating that bridge from the Bend fork's typed interface is the follow-up that closes S3 (KTD8).
- R5. The bridge's codecs, built from `proved-cell`'s, reject at the boundary every value the Bend types do not admit. That covers:
  - out-of-range numbers, including 64-bit values above `Number.MAX_SAFE_INTEGER`;
  - unknown variant tags;
  - lists and strings longer than the cell's declared size cap.
- R6. The bridge's types make illegal states unwritable. Calling a lifecycle step from the wrong state, or building a constrained value without its codec, fails to compile.

**Build gates**

- R7. The build fails when the compiled core:
  - uses a JavaScript construct outside the set Bend's emitter produces;
  - touches a host global, the clock, randomness, `eval`, `Function` or `Intl` in an empty Boa realm;
  - exceeds Boa's loop, recursion or stack limits on inputs of the largest size the codecs allow.
- R8. The build runs the core on at least 1,000 seeded inputs on Bend native, Boa native and Node, and fails on any difference.
  - The inputs come from the cell's own `CASES.bend`, a pure Bend generator over `SPEC.bend`'s types, so no TypeScript generates them and no type is copied.
  - The inputs include boundary values and 64-bit values above `Number.MAX_SAFE_INTEGER`.
  - Outputs are compared in one canonical encoding: compact JSON with sorted keys.
- R9. The Boa engine crates build for the native target and for `wasm32-unknown-unknown` inside the repo's existing merge-queue gate.

**Proving slice and toolchain**

- R10. An example cell is proved, compiled, gated, run through the differential, and wired through a `Sandwich` in a package that builds and typechecks; one in-process check calls the compiled core through the bridge (KTD13). It models a DMMF lifecycle with:
  - constrained types and one type per state;
  - a `Result` pipeline of at least three steps;
  - a 64-bit timestamp;
  - a list field and a string field.

  Its laws are universally quantified and prove that illegal transitions cannot happen, that every transition preserves the lifecycle invariants, and one property of the timestamp.
- R11. One `nix develop` provides `bend` with its pinned proof kernel, the Rust toolchain for the native and WebAssembly targets, and the gate command line tool. Nothing is downloaded at build time.

### Success Criteria

- A planner of the origin plan's Phase 1 can see from this MVP's code and stop-condition record, without guessing:
  - whether Bend can carry 64-bit domain values;
  - whether Bend's type surface can drive generation;
  - how its `.mjs` behaves in Boa.
- A reviewer reads `SPEC.bend` and `LAWS.bend` for the example cell and can tell what the cell guarantees without reading `main.bend` or any TypeScript.

### Scope Boundaries

**Deferred for later**

- Generating the TypeScript bridge (types, codecs, `Workflow.make` value, `Sandwich` shell). S3 fired; the immediate follow-up adds a typed-interface output to the public `systemfsoftware/bend` fork (exported types with named fields and function signatures, taken from Bend's typed AST before BendTT erases names), bumps the flake input, and replaces the example's hand-written bridge with a projection of that output (KTD8).
- A `--orphans` check refusing `.bend` files outside a proved cell. It is a new repository gate, which the Evaluator surface class puts in its own PR with a red-then-green proof.
- `Sandwich.stateful`, `Sandwich.writer` shells for proved cores, versioned state with proved upcasters, and the step ledger and replay. These are the origin plan's Phase 1.
- A Boa WebAssembly npm package. The MVP only proves the engine compiles to WebAssembly.
- A per-instruction fuel budget, an allocation cap and a peak-memory readout, which need engine changes. Gate R7 uses the limits upstream Boa already exposes.
- The WebAssembly leg of the differential run.
- Comparing a Boa build without `Intl` against a UTC-only build.
- A pure-JavaScript gate profile for TypeScript presentation formatters. The example cell has no formatter.
- Moving any existing cell or package onto the proved path, and deleting any custom lint rule.
- A full re-implementation of the handle and scope model. The MVP reuses `effect-cell-types`' own.

**Outside this library's identity**

These are carried from the origin plan:

- TypeScript-authored domain decisions as a supported path.
- Loading code at runtime.
- Boa in any production runtime.

#### Deferred to Follow-Up Work

- Update the origin plan's Phase 0 and Phase 1 to cite this MVP's answers once PR3 merges.

### Sources / Research

- `docs/plans/2026-12-06-0134-refactor-bend-boa-proved-core-plan.md`: the endgame KD1–KD9 and the Phase 0 go/no-go criteria that become S1–S5.
- `packages/effect-cell-types/src/Workflow.ts` (`make`), `packages/effect-cell-types/src/Sandwich.ts` (`named`): the contracts a proved workflow plugs into. `make` takes command, decision and error schemas plus a `decide` function returning `Result`.
- `packages/trace/trace-spec/package.json`, `packages/sim/differential-spec/package.json`: the only workspace dependents of `effect-cell-types`.
- `AGENTS.md`, Stack & Conventions: production code uses `effect-cell-types` for workflow and cell contracts, and `effect-schema-vite` for Schema property tests.
- `docs/solutions/` learnings:
  - generated schema round-trip laws do not prove refusal, so rejection properties are needed;
  - portable declaration emit needs companion types re-exported from the entry;
  - pack lifecycle hooks must not build;
  - a new package's oxlint setup must follow the gate shapes the repo already enforces.
- The public `systemfsoftware/bend` fork of `bendlang/bend` exposes `bend-with-bendtt`. That package pins the Lean 4.34.0 kernel `bend --verdict` needs. Other systemfsoftware repos consume it as a pinned flake input.
- `systemfsoftware/comment-checker` `flake.nix`: Rust from `rust-overlay` via `rust-toolchain.toml`, built with `makeRustPlatform` and `buildRustPackage` from `Cargo.lock`.
- Bend's JavaScript output, per learnings from earlier Bend use:
  - `Nat` crosses to JavaScript as a `Number` and throws above 2^48−1;
  - lists cross as nested `{$:"Con",head,tail}` records;
  - array arguments are mutated in place by the FFI.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A proved cell plugs into `effect-cell-types` through `Workflow.make` and `Sandwich.named`.** The bridge's `decide` is complexity 1: it calls the compiled core, and the runtime's codecs turn Bend's result tags into `Result`. This keeps the repo's rule that production cells use `effect-cell-types` contracts, and reuses its handle, scope and handler-exhaustiveness checks without editing them. Governs R1, R4.
- KTD2. **Bend comes from the public `systemfsoftware/bend` fork at one pinned commit.** It is a flake input exposing `bend-with-bendtt`, and the vendored `repos/bend` tree is the same commit, so source reads under REPO-W4 match the compiler that runs. That pinned build already carries the exact Lean kernel the verdict needs. Two alternatives were rejected:
  - Upstream `bendlang/bend` v2.0.40 through its install script fetches the Lean kernel into `$HOME` at first run, outside Nix, which breaks R11.
  - Upstream's own flake ships no lock file and no pinned Lean kernel, so the verdict's kernel is not reproducible.

  Governs R3, R11.
- KTD3. **Rust comes from `rust-overlay`, driven by a root `rust-toolchain.toml`** listing the stable channel, `clippy`, `rustfmt` and the `wasm32-unknown-unknown` target. The gate tool is a flake package built with `makeRustPlatform` from the committed `Cargo.lock` and added to the dev shell. Nix fetches the crates.io dependencies `Cargo.lock` names, so no build downloads outside Nix. A flake check builds `boa_engine` for `wasm32-unknown-unknown` with U3's recorded feature set. This follows `comment-checker`. Governs R9, R11.
- KTD4. **Boa's engine crates are copied, not subtree-merged, from `boa-dev/boa` tag `v0.22` into `crates/`.** The upstream tag and commit are recorded in the workspace `Cargo.toml` metadata. The copy covers `boa_ast`, `boa_engine`, `boa_gc`, `boa_interner`, `boa_macros`, `boa_parser` and `boa_string`, plus the supporting workspace crates `boa_engine` requires (`boa_icu_provider`, `tag_ptr`, `small_btree`). Under REPO-O1 the crates are owned outright, and Origin KD5 governs them. Governs R2, R9.
- KTD5. **The compiled core is a build product, not committed.** The cell package's `build` script runs the build driver before bundling, so the `.mjs` is re-gated and re-compared on every gate run and cannot drift from its Bend source. The bridge imports it through a package `imports` entry whose `types` condition names a hand-written declaration and whose `default` condition names the compiled file. Governs R3, R4.
- KTD6. **Every number at a cell boundary is a fixed-width Bend type, never `Nat`.** Bend 2.0.40 has no 64-bit integer (`repos/bend/README.md`: Nat, U32 and F32 only), so a 64-bit value is a record of two `U32` words in Bend. It crosses as branded `bigint`, and narrower fixed-width values cross as branded `number`. Codecs copy arrays in both directions so the FFI's in-place mutation cannot reach caller data. How Bend 2.0.40 represents 64-bit values is discovered in U5, and failing that triggers S1. Governs R5, R10.
- KTD7. **The verdict and the build are separate merge-gating tasks.** The cell package's `test:proofs` turbo task runs the verdict, with its inputs limited to the cell's `.bend` files so its cache follows them; PR3 adds `test:proofs` to the root `gate:test` turbo task list, so `pnpm check:ci`, which the Mergify condition `build · lint · typecheck · test / the gate (pnpm check:ci)` names, fails on a failed verdict. The flake check `proved-cell-example-verdict` runs it in the Nix sandbox, under the `nix / outputs match across systems` condition. The root `turbo.json` declares `test:proofs` (`outputs: []`); the example's `turbo.json` limits its inputs to `cell/{SPEC,LAWS,main,PROOF}.bend` and makes `test` depend on `build`. CI's gate already runs inside `nix develop` (`.github/workflows/reusable-ci.yml`), so `bend` and `boa-cell-gate` are on its PATH. The package's `build` runs the driver (compile, gate, differential), and the flake check `proved-cell-example-gate` runs it in the Nix sandbox. The Boa native and WebAssembly builds run as flake outputs (KTD3). Governs R3, R7, R8.
- KTD8. **Generated TypeScript types come only from a structured typed-interface output of the Bend compiler.** That output carries exported types, named record fields and function signatures, and is emitted by the public `systemfsoftware/bend` fork from its typed AST before BendTT erases names. Regular expressions over BendTT and scanning compiled `.mjs` are forbidden. Bend 2.0.40 has no such output (S3), so PR3 holds one flagged exception: the example's hand-written `src/bridge.ts` and `src/core.d.mts`, which the follow-up deletes. Governs R4, R6.
- KTD9. **The differential's cases come from a pure Bend generator in the cell, streamed over pipes.** `CASES.bend` derives at least 1,000 cases from a seeded U32 generator plus explicit boundary vectors, using `SPEC.bend`'s own types, runs each on the native core, and prints one record per case: the step, its arguments and its expected output, all in the canonical encoding. The Boa leg (`boa-cell-gate cases`) and a Node leg read the arguments from that stream and print their outputs, and the driver compares bytes. Everything runs over pipes inside the build or the Nix sandbox: no TypeScript, no test doubles and no host temporary files. Governs R7, R8.
- KTD10. **The gate sets its own run limits through `boa_engine`'s runtime-limit setters:** loop 1,000,000, recursion 256 and stack 16,384 (`crates/boa_cell_gate/src/limit.rs`); Boa's upstream defaults differ (recursion 512, stack 10,240, no loop limit, `crates/boa_engine/src/vm/runtime_limits.rs`). Each limit hit maps to a typed gate error, never a host crash. The Boa leg of the differential runs every case, including the maximum-size boundary vectors, under these limits, which is R7's run-limit leg. Governs R7.
- KTD11. **The build driver is a shell script, `proved-cell-build`, in a private package.** `proved-cell-build <cell-dir> <out-dir>` refuses a `main.bend` that imports `LAWS.bend` or `PROOF.bend`; compiles `main.bend` to `<out-dir>/core.mjs`; runs `boa-cell-gate subset` on it; then runs the KTD9 differential, deleting the output on any failure. It never runs the verdict (KTD7). A missing `bend`, `boa-cell-gate` or `node` fails naming `nix develop`. Nix packages it beside `bend-with-bendtt` and `boa-cell-gate`. It holds no decision logic. Governs R3, R7, R8.
- KTD13. **PR3 adds four test surfaces, each for behaviour neither `tsc` nor the Bend proofs establish, none with host IO or test doubles.** (1) In-process properties in `proved-cell`, through `@systemfsoftware/effect-schema-vite` (a new devDependency) and its generated schema-laws entry, plus in-source `import.meta.vitest` property blocks (with `vitest.config.ts` `includeSource` and the `tsdown.config.ts` `define` that strips `import.meta.vitest` from published output) in the non-IO modules `Boundary.schema.ts` and `BendCodec.ts` where the test-discipline lint admits them: `stampToU64` and `stampRoundTrip`, and R5's rejections (out-of-range numbers, stamps outside U64, unknown tags, over-cap lists and strings, array-copy isolation). (2) `boa_cell_gate` Rust tests run by Cargo in the Nix sandbox against the real parser and emptied realm: refusing `try`, `with`, classes, `Date`, `Intl`, `Function`, `eval`, `Math.random`, other `throw` shapes, an endless loop, unbounded recursion, stack-limit exhaustion, and host-global access (`globalThis`, `console`), and admitting KTD12's two shapes. (3) A `tsc`-only negative fixture for R6 using `@ts-expect-error`, at `tests/__fixtures__/illegal-states.ts`, included by the example's typecheck tsconfig; the PR records that removing one directive makes `typecheck` fail, so the fixture cannot pass vacuously. (4) One in-process check, `tests/bridge.integration.test.ts`, a single `effect-gherkin-spec` Feature that imports the example by its package name (never `../src`) and calls the compiled `core.mjs` through its workflows, one accepted and one refused call per step, plus refusals on the bridge's concrete schemas: a stamp above 2^53−1, a list over 8 lines, a note over 64 characters, an out-of-range U32 and an unknown variant tag, because the hand-written bridge and declaration cannot be checked against the compiled core by `tsc`. No test re-proves a `LAWS.bend` rule, spawns a binary, writes a file, or exercises the in-memory adapters. Governs R5, R6, R7, R10.
- KTD12. **The subset gate will admit exactly the throw shapes Bend's emitter writes, and nothing catches them.** Bend 2.0.40's compiled preamble throws string literals in its `Nat` and array range checks (`throw "bend: runtime fail-stop"`) and `new Error(...)` built from string literals and identifiers in its effect registry. U4 adds a `throw` visitor to `subset.rs` (today every `throw` passes). The gate will admit a `throw` whose argument is a string literal, or a `new Error` whose arguments are string literals and identifiers joined by `+`; any other `throw`, and every `try`, is refused. A throw at run time on a case the codecs admit fails the differential, because a proved total cell on valid input must never trap. The gate judges compiled emitter output, not cell domain logic, so it is Rust host tooling rather than Bend-proved logic; KTD13 (2) is its failure-mode proof. U4 also makes `cases` name the failing case's index and export in its error. Governs R7.

### High-Level Technical Design

The cell's proof and build pipeline: `test:proofs` runs the verdict branch (KTD7); `proved-cell-build` runs the rest (KTD11):

```mermaid
flowchart TB
  CELL["cell dir: SPEC.bend, LAWS.bend,<br/>main.bend, PROOF.bend, CASES.bend"] --> VERDICT{"test:proofs: bend PROOF.bend --verdict<br/>(own cached task, KTD7)"}
  VERDICT -->|fails| STOP1["merge blocked"]
  CELL --> COMPILE["proved-cell-build: bend main.bend -o core.mjs"]
  COMPILE --> G1{"boa-cell-gate subset<br/>(boa_parser AST, KTD12)"}
  G1 --> STREAM["bend CASES.bend: step, args,<br/>expected output per case (KTD9)"]
  STREAM --> BOA{"Boa leg: boa-cell-gate cases<br/>(empty realm + run limits)"}
  STREAM --> NODE{"Node leg"}
  BOA --> CMP{"byte compare"}
  NODE --> CMP
  CMP -->|identical| OUT["core.mjs ready for the bridge"]
  G1 -->|violation| STOP2["build fails, output deleted"]
  BOA -->|limit or throw| STOP2
  CMP -->|divergence| STOP2
```

The dependency shape. Boa appears only at build time:

```mermaid
flowchart LR
  EX["proved-cell-example (private)"] --> RT["proved-cell (runtime)"]
  EX -. build-time .-> CG["proved-cell-build (private shell driver)"]
  RT --> ECT["effect-cell-types (unchanged)"]
  CG --> GATE["boa-cell-gate CLI (crates/, Nix package)"]
  GATE --> BOA["boa_engine + boa_parser (crates/)"]
  CG --> BEND["bend-with-bendtt (flake input)"]
```

### Output Structure

```text
rust-toolchain.toml
Cargo.toml
Cargo.lock
crates/
  boa_ast/ boa_engine/ boa_gc/ boa_interner/ boa_macros/ boa_parser/ boa_string/ boa_icu_provider/ tag_ptr/ small_btree/
  boa_cell_gate/
packages/proved-cell/
  proved-cell/            runtime anchor (published)
  proved-cell-build/      build driver: bin/proved-cell-build (private)
  proved-cell-example/    example lifecycle cell (private)
    cell/                 SPEC.bend LAWS.bend main.bend PROOF.bend CASES.bend
    src/                  bridge.ts (S3-bounded), core.d.mts, adapters.ts, mod.ts
repos/bend/               vendored Bend source (PR1)
```

### Assumptions

- The fork's flake already exposes `bend-with-bendtt` for `x86_64-linux` and `aarch64-linux`, the systems this flake builds.
- Boa v0.22's engine builds for `wasm32-unknown-unknown` with default features off, or with a feature set U3 can record. Failing that triggers S5.

---

## Implementation Units

### PR1: Vendor the Bend source

Waits on: nothing.

### U1. Vendor Bend under `repos/bend`

- **Goal:** Bend questions are answered from vendored source at the same commit the toolchain runs.
- **Requirements:** R3 (REPO-W4 support), KTD2.
- **Dependencies:** none.
- **Files:** `subtrees.toml`, `repos/bend/` (subtree).
- **Approach:** Add a `subtrees.toml` entry for the public `systemfsoftware/bend` fork. Subtree-add it at the commit KTD2 pins, following the repo's subtree vendoring procedure. This PR also carries the origin plan file, so the origin cited by PR3 exists on `main`.
- **Patterns to follow:** existing `subtrees.toml` entries; the `git-subtree-vendor` skill.
- **Test expectation:** none, because this is vendoring only.
- **Verification:** `repos/bend` matches the pinned commit's tree, and `pnpm check:local` passes.

### PR2: The example cell's spec and laws

Waits on: nothing. Origin KD9 requires `SPEC.bend` and `LAWS.bend` to change in a PR of their own, so no implementation change can weaken a law in the same diff.

### U9. Example cell spec and laws

- **Goal:** The example cell's guarantees are written down and reviewed before any implementation exists.
- **Requirements:** R10. Stop condition S2. KTD6.
- **Dependencies:** none.
- **Files:** `packages/proved-cell/proved-cell-example/cell/SPEC.bend`, `packages/proved-cell/proved-cell-example/cell/LAWS.bend`.
- **Approach:**
  1. Model a small lifecycle with one type per state:
     - drafted, submitted, approved, rejected;
     - constrained fields, a 64-bit decision timestamp, a bounded list of line items and a bounded note string;
     - a refusal reason for each constraint, and laws that every refusal names a constraint the input breaks, including a submitted order decoded from outside the cell.
  2. Keep the files to types, laws and the predicates the laws are stated in. No step is implemented or declared here; `main.bend` declares the steps, and the laws fix their types.
  3. Use the laws R10 lists: illegal transitions are impossible, every transition preserves the state invariants, and the timestamp is monotonic across a transition.
- **Test expectation:** none, because there is no implementation to prove yet. U5 proves these laws.
- **Verification:** Both files parse with the `bend` build that KTD2 pins, run from its flake.

### PR3: Toolchain, Boa gate, the proved-cell family and the example proofs

Waits on:

- PR1, for merge order only. PR1 is a subtree history PR that merges with a merge commit, while this group merges by squash.
- PR2, needed before this group starts, because U5 proves the laws PR2 adds. This group builds on PR2's branch.

### U2. Toolchain, Cargo workspace and repo map

- **Goal:** One `nix develop` provides Bend with its kernel, Rust for both targets, and a root Cargo workspace.
- **Requirements:** R11, KTD2, KTD3.
- **Dependencies:** none.
- **Files:**
  - `flake.nix`, `flake.lock`;
  - `rust-toolchain.toml`, `Cargo.toml`, `Cargo.lock`;
  - `AGENTS.md`;
  - `pnpm-workspace.yaml`;
  - dprint and gritlint ignore entries for `crates/` and `repos/bend`, if those tools would otherwise scan them.
- **Approach:**
  1. Add the `bend` and `rust-overlay` flake inputs and put `bend-with-bendtt` and the overlay toolchain in the dev shell.
  2. Add the root `Cargo.toml` with `members = ["crates/*"]` and `unsafe_code = "deny"` only for `boa_cell_gate`. Boa's own crates keep upstream's lint settings.
  3. Add the `packages/proved-cell/*` glob to the workspace.
  4. In `AGENTS.md`, list `crates/` in the Directory Map and Surface Classes as Editable, and extend REPO-O1 to `crates/`.
- **Patterns to follow:** `systemfsoftware/comment-checker` `flake.nix` and `rust-toolchain.toml`. Other systemfsoftware repos already consume the `bend` flake input at a pinned commit.
- **Test expectation:** none, because this is toolchain configuration. Proof comes from U3 and U5 using it.
- **Verification:**
  - In the dev shell, `bend --version` reports 2.0.40 and `bend` checks a trivial proof with `--verdict`.
  - `$(rustc --print sysroot)/lib/rustlib/wasm32-unknown-unknown` exists, so its standard library is installed.

### U3. Copy Boa's engine crates

- **Goal:** Boa is first-party code that builds natively and for WebAssembly.
- **Requirements:** R2, R9, KTD4. Stop condition S5.
- **Dependencies:** U2.
- **Files:** `crates/boa_ast/`, `crates/boa_engine/`, `crates/boa_gc/`, `crates/boa_interner/`, `crates/boa_macros/`, `crates/boa_parser/`, `crates/boa_string/` `crates/boa_icu_provider/`, `crates/tag_ptr/`, `crates/small_btree/`, `Cargo.toml` workspace dependencies and `[workspace.metadata]`.
- **Approach:**
  1. Copy each crate at tag `v0.22`, keeping upstream's MIT license file.
  2. Rewrite intra-Boa dependencies to workspace path dependencies.
  3. Record the upstream tag and commit in workspace metadata.
  4. Find the smallest feature set that builds `boa_engine` for `wasm32-unknown-unknown`, and record it in the workspace dependency declaration.
  5. Leave engine source unedited in this unit.
- **Test expectation:** none added. Boa's own upstream unit tests stay inside the copied engine source, which this unit leaves unedited; they are upstream code, not PR3 tests.
- **Files (flake):** a `flake.nix` check `boa-engine-wasm32` that builds `boa_engine` for `wasm32-unknown-unknown` with the recorded feature set (KTD3).
- **Verification:**
  - Building `boa_engine` succeeds for the host target.
  - `nix build .#checks.<system>.boa-engine-wasm32` succeeds.
  - If the WebAssembly build needs engine edits larger than one PR, stop under S5.

### U4. The `boa-cell-gate` crate and command line tool

- **Goal:** One build-time tool runs gate 1 (JavaScript subset) and the Boa leg of the differential inside an emptied realm under run limits, each failing with a typed error.
- **Requirements:** R7, R8, R9, KTD7, KTD10, KTD12.
- **Dependencies:** U3. The subset allowlist also needs U5's emitter record.
- **Files:** `crates/boa_cell_gate/Cargo.toml`, `crates/boa_cell_gate/src/` (library and binary), `crates/boa_cell_gate/tests/`, plus the `flake.nix` package output `boa-cell-gate` and its dev shell entry.
- **Approach:**
  1. **Subset check:** parse with `boa_parser` and walk the AST. Refuse `try`, `with`, classes, and the identifiers `Date`, `Intl`, `Function`, `eval` and `Math.random`. Admit only KTD12's two `throw` shapes.
  2. **Execution:** run in a realm whose global object holds only the ECMAScript intrinsics the core uses, with `Date`, `Math.random`, `eval`, `Function`, `Intl` and host objects removed.
  3. **Run limits:** loop 1,000,000, recursion 256 and stack 16,384 from `boa_engine`'s runtime limits (KTD10).
  4. **Cases mode:** `boa-cell-gate cases <core.mjs> <export> <cases-path>` reads newline-delimited JSON argument arrays (U4 makes `-` as `<cases-path>` read stdin, so the driver feeds the in-memory stream with no temporary files) and prints one canonical output per line. A throw or limit hit ends the run with a typed error naming the case.
- **Test expectation:** KTD13 (2): Rust tests under `crates/boa_cell_gate/tests/`, run by `cargo test` inside the `boa-cell-gate` Nix build, against the real parser and realm. The first build's tests are replaced, not restored as they were.
- **Verification:**
  - `nix build .#boa-cell-gate` succeeds on both flake systems in the merge queue (no local Nix builds; locally run `cargo test -p boa_cell_gate` and `cargo build -p boa_cell_gate`); the PR body names the queue run.
  - The tool is on `PATH` in the dev shell, and the example's build runs it.

### U5. Example cell implementation and proofs

- **Goal:** The example cell from U9 is implemented and proved, compiles to `.mjs` and native, and answers S1–S3.
- **Requirements:** R3, R10. Stop conditions S1, S2, S3. KTD6, KTD8.
- **Dependencies:** U2, U9.
- **Files:** `packages/proved-cell/proved-cell-example/cell/main.bend`, `PROOF.bend`, `cell.manifest.json`.
- **Approach:**
  1. Implement submit as a three-step `Result` pipeline (validate, price, transition), and the decisions, in `main.bend` against U9's spec. The pipeline's stages are implementation, not spec (S2).
  2. Prove every law from U9 in `PROOF.bend`.
  3. Record what Bend 2.0.40 offers for each of these:
     - representing 64-bit values (KTD6, S1);
     - splitting spec from implementation (S2);
     - a machine-readable type surface (KTD8, S3);
     - the JavaScript constructs its `.mjs` emits, and whether it recurses on the JavaScript stack.

     U10 records each answer.
- **Execution note:** `SPEC.bend` and `LAWS.bend` are fixed by PR2. If a law cannot be proved, stop under S1 or S2 rather than weakening it. Any change to those files needs its own PR.
- **Test scenarios:**
  - `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`.
  - A deliberately broken `main.bend`, such as approving from drafted, fails `--verdict`. This is checked once during development and not committed.
- **Verification:** The verdict passes, and the `.mjs` and native builds both succeed.

### U6. The `proved-cell` runtime package

- **Goal:** A small published runtime turns a compiled core plus its codecs into an `effect-cell-types` workflow, and owns the boundary codecs every cell shares.
- **Requirements:** R1, R4, R5, R6, KTD1, KTD6.
- **Dependencies:** U5's representation answers.
- **Files:**
  - `packages/proved-cell/proved-cell/package.json`, `tsdown.config.ts`, `oxlint.config.ts` (the recommended preset);
  - `src/mod.ts`, `src/proved-cell.workflow.ts`, `src/BendCodec.ts`, `src/Boundary.schema.ts`;
  - `package.json` `test` script and the `@systemfsoftware/effect-schema-vite` devDependency for KTD13 (1);
  - `.changeset/` entry.
- **Approach:**
  - `provedCell` wraps a core function with command, decision and error schemas and calls `Workflow.make`. Its `decide` stays complexity 1.
  - `BendCodec` provides the shared codecs:
    - Bend's tagged `{$:...}` variants to and from Effect tagged unions;
    - cons lists to and from arrays, with a size cap;
    - 64-bit integers to and from branded `bigint`, and narrower fixed-width integers to and from branded `number` (KTD6);
    - bounded strings.

    Every codec copies arrays.
  - `effect-cell-types` is a peer dependency, and nothing in it changes (R1).
- **Patterns to follow:** `packages/schema/effect-schema-discovery` for the build layout, and `effect-cell-types`' `oxlint.config.ts` preset.
- **Test expectation:** KTD13 (1): in-process `effect-schema-vite` properties in `src/`, with no IO. The demo cell and helper bindings the first build's blocks anchored to stay deleted.
- **Verification:** `pnpm --filter @systemfsoftware/proved-cell typecheck`, `lint` and `test` pass under the recommended preset, `attw --pack` reports no problems, and the example package's bridge builds on these codecs.

### U7. The `proved-cell-build` driver and the example's case stream

- **Goal:** One command compiles, gates and differentially runs a cell, never running the proof verdict, emitting the compiled core only when every step passes.
- **Requirements:** R3, R7, R8, R11, KTD7, KTD9, KTD11, KTD12. Stop condition S4.
- **Dependencies:** U4, U5.
- **Files:**
  - `packages/proved-cell/proved-cell-build/package.json` (private, `bin`), `packages/proved-cell/proved-cell-build/bin/proved-cell-build`;
  - `packages/proved-cell/proved-cell-example/cell/CASES.bend`;
  - `flake.nix`: the `proved-cell-build` package in the dev shell, and the check `proved-cell-example-gate` that runs the driver on the example cell in the Nix sandbox.
- **Approach:**
  0. Refuse a `main.bend` that imports `LAWS.bend` or `PROOF.bend`, before compiling.
  1. The driver is a bash script: `set -euo pipefail`, one function per step, each failure printing what is wrong and the next step, and the output directory removed on any failure.
  2. `CASES.bend` imports `main.bend` and `SPEC.bend`. Its `main` builds at least 1,000 cases for `submit`, `approve` and `reject` from a seeded U32 generator, plus boundary vectors: empty and eight-line lists, empty and 64-character notes, U32 0 and 4294967295, and stamps whose high word exceeds `0x001FFFFF` (above 2^53−1). It prints one tab-separated record per case: the export name, the argument array and the native output, both in compact sorted-key JSON. Notes draw from `[a-z0-9]`, so no JSON escaping is needed.
  3. The Boa leg feeds each export's argument arrays to `boa-cell-gate cases <core.mjs> <export> -`; the Node leg runs the compiled core in `node` on the same arrays with a sorted-key encoder. The driver exits non-zero unless the stream holds at least 1,000 cases covering `submit`, `approve` and `reject` and every listed boundary vector. It compares each leg's lines with the native outputs byte for byte and prints the first differing case in full.
  4. The old `proved-cell-codegen` package is deleted with its generated output and its `.gitignore` entry.
- **Test expectation:** none for the driver itself; the verdict task, the example's build and both flake checks exercise every step on each gate run.
- **Verification:** In the dev shell, `proved-cell-build packages/proved-cell/proved-cell-example/cell <out>` prints the subset pass and the differential's case count (at least 1,000), and exits 0. The merge-queue check `proved-cell-example-gate` succeeds (no local Nix builds). S4 is recorded as not triggered only from that run on PR3's final head.

### U8. The `proved-cell-example` package

- **Goal:** The example cell is used from TypeScript through a real `Sandwich`, and the package builds and typechecks end to end.
- **Requirements:** R6, R10, R1, R4, R5. KTD1, KTD5, KTD8.
- **Dependencies:** U6, U7.
- **Files:** `packages/proved-cell/proved-cell-example/package.json` (private; `build` runs the driver, then `tsdown`; an `imports` entry `#core`; `test` and `test:proofs` scripts; `@systemfsoftware/effect-gherkin-spec` devDependency), `tests/bridge.integration.test.ts`, `tests/__fixtures__/illegal-states.ts`, `turbo.json`, `oxlint.config.ts` (the recommended preset), `tsconfig*.json`, `tsdown.config.ts`, `src/core.d.mts`, `src/bridge.ts`, `src/adapters.ts`, `src/mod.ts`.
- **Approach:**
  - `src/core.d.mts` declares the compiled core's exports in Bend's wire shapes. `src/bridge.ts` composes the cell's codecs from `proved-cell`'s `Boundary` and `BendCodec`, one Schema class per lifecycle state, a `provedCell` workflow per step whose `decide` calls the core, and one `Sandwich.named` shell per step. Every function stays straight-line.
  - Both `src/bridge.ts` and `src/core.d.mts` open with a comment naming them the S3-bounded exception and the follow-up that deletes it (KTD8).
  - `src/adapters.ts` holds the example's production read and write adapters over an in-memory store, each straight-line; they are the composition root's shims, not test doubles, and no test exercises them.
- **Test expectation:** KTD13 (3) and (4): a `tsc`-only negative fixture for R6, and one in-process check calling the compiled core through the bridge. No adapter doubles and no lifecycle re-proof.
- **Verification:** `pnpm --filter proved-cell-example build`, `typecheck` and `lint` pass. `trace-spec` and `differential-spec` tests pass with no diff under `packages/effect-cell-types`.

### U10. Record the Phase 0 answers

- **Goal:** A Phase 1 planner can read every feasibility answer the MVP settled, and every stop condition's outcome, from one committed learning.
- **Requirements:** R10, Success Criteria. Stop conditions S1–S5.
- **Dependencies:** U3, U4, U5, U7.
- **Files:** one learning under `docs/solutions/`, written with `ce-compound`.
- **Approach:** Record, each with the evidence that settled it:
  - how Bend 2.0.40 represents 64-bit values (two `U32` words);
  - whether the spec split works;
  - the type surface: S3 triggered, with the positional `core.bendtt` excerpt, and the typed-interface follow-up in the Bend fork;
  - the JavaScript constructs Bend emits: tail calls trampolined through `run_loop`, non-tail recursion on the native stack, and KTD12's throw shapes with whether each is reachable from the cell's exports;
  - the Boa runtime limits used;
  - the WebAssembly feature set;
  - the outcome of each stop condition, with S4 taken from the final head's differential run;
  - the first U7 build's failure: a generator linted under the wrong preset and tested with host IO, and how the redesign ruling replaced it.

  The deferred answers (fuel, allocation, the WebAssembly differential leg, `Intl`) are named as open.
- **Test expectation:** none, because this is a documentation record.
- **Verification:** The learning exists on the branch and cites the code or command behind each answer.

---

## Verification Contract

| Check                               | Command                                                                                                                                                                                                                            | Proves                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Repo gate                           | `pnpm check:local`                                                                                                                                                                                                                 | formatting, lint, build and typecheck for every changed package |
| Cell build                          | `proved-cell-build` on the example cell, run by its `build` and by `nix build .#checks.<system>.proved-cell-example-gate`                                                                                                          | R7 (subset, empty realm, run limits), R8                        |
| Driver and build-product invariants | `proved-cell-build` refuses a `main.bend` importing `LAWS.bend` or `PROOF.bend` and contains no `--verdict`; `git ls-files 'packages/proved-cell/**/core.mjs'` is empty; `src/bridge.ts` and `src/core.d.mts` carry the S3 comment | R3, R4, R8                                                      |
| Phase 0 record                      | the U10 learning under `docs/solutions/` cites the command or output behind each answer and each stop condition                                                                                                                    | R10, Success Criteria                                           |
| Boa native and WebAssembly builds   | `cargo build -p boa_engine` and `nix build .#checks.<system>.boa-engine-wasm32` (CI builds changed flake outputs)                                                                                                                  | R9                                                              |
| Gate package on both systems        | `nix build .#boa-cell-gate` (merge queue run, cited by ID)                                                                                                                                                                         | R9                                                              |
| Dev shell toolchain                 | inside `nix develop`: `bend --version`, `test -d "$(rustc --print sysroot)/lib/rustlib/wasm32-unknown-unknown"`, `boa-cell-gate --version`, `proved-cell-build` on `PATH`                                                          | R11                                                             |
| No Boa at runtime, and scope        | the packed `package.json` of `@systemfsoftware/proved-cell` (`pnpm pack --dry-run`) lists no Boa or `crates/` dependency; `git diff --name-only origin/main...HEAD` adds packages only under `packages/proved-cell/` and `crates/` | R2                                                              |
| Package checks                      | `pnpm --filter <package> typecheck` and `lint` for `@systemfsoftware/proved-cell` and `proved-cell-example`, and `attw --pack` for `proved-cell`                                                                                   | R4, R6 (positive), R10's wiring                                 |
| Cell proofs                         | `pnpm --filter proved-cell-example test:proofs`; `nix build .#checks.<system>.proved-cell-example-verdict` in the merge queue                                                                                                      | R3, R10's proofs                                                |
| Codec properties                    | `pnpm --filter @systemfsoftware/proved-cell test`                                                                                                                                                                                  | R5                                                              |
| Negative compile fixture            | `pnpm --filter proved-cell-example typecheck` (`tests/__fixtures__/illegal-states.ts`)                                                                                                                                             | R6 (negative)                                                   |
| Gate refusals                       | `cargo test -p boa_cell_gate` inside the `boa-cell-gate` Nix build, in the merge queue                                                                                                                                             | R7 (refusals and limits)                                        |
| Bridge against the compiled core    | `pnpm --filter proved-cell-example test` (`tests/bridge.integration.test.ts`)                                                                                                                                                      | R4, R10's wiring                                                |
| Compatibility                       | `pnpm --filter trace-spec build test`, `pnpm --filter differential-spec build test`, and an empty `git diff origin/main -- packages/effect-cell-types`                                                                             | R1                                                              |
| CI                                  | `gh pr checks --watch --fail-fast`                                                                                                                                                                                                 | REPO-D1                                                         |

Run only scoped package checks locally, never the full suite. Mutation runs stay in CI (REPO-D3).

**Tests (KTD13).** `pnpm --filter @systemfsoftware/proved-cell test` (properties), the `boa-cell-gate` Nix build's `cargo test`, `pnpm --filter proved-cell-example typecheck` (the R6 fixture) and `test` (the bridge check), and `pnpm --filter proved-cell-example test:proofs` with the flake check `proved-cell-example-verdict` (R3, R10's proofs).

---

## Definition of Done

- Every requirement R1–R11 is shown by a check in the Verification Contract, or a stop condition S1–S5 has fired and is reported with its evidence.
- PR1 is merged with a merge commit, and PR2 and PR3 by squash, all green in the merge queue.
- The U10 learning records every Phase 0 answer the MVP settled, and the outcome of each stop condition.
- A `.changeset/` entry exists for `proved-cell`, whose body states consumer-visible facts only. `proved-cell-build` and `proved-cell-example` are private.
- No code from abandoned approaches remains in the diff (the first `proved-cell-codegen` and the first build's tests included), and no committed generated files exist.
- `packages/effect-cell-types` is byte-identical to its state on `main` before PR3.
