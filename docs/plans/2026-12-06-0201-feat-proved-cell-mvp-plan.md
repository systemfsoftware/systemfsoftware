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
  - a new `packages/proved-cell/` family that turns a proved Bend cell into a `Workflow` and `Sandwich` shell for `effect-cell-types` (KTD1);
  - a Boa-based gate under `crates/` that checks every compiled core at build time (KTD4, KTD7).
- **Authority:**
  1. The origin plan's Key Decisions KD1–KD9 govern direction.
  2. This plan's Product Contract governs MVP scope.
  3. The KTDs govern mechanism.
- **Stop conditions:** Stop and report, without working around it, when any of these holds. A stop is a finding that would change KD1–KD9, and the decision on it belongs to the maintainer.
  - S1. A law over the 64-bit timestamp cannot be proved in Bend 2.0.40.
  - S2. `SPEC.bend` and `LAWS.bend` cannot live apart from `main.bend` and `PROOF.bend` without implementation details leaking into the spec.
  - S3. Generating declarations and codecs needs a hand-written Bend parser or a hand-maintained copy of the Bend types (KTD8).
  - S4. The differential run (R8) shows a divergence nobody can explain.
  - S5. Building Boa for `wasm32-unknown-unknown` needs engine edits larger than one PR.
- **Execution profile:** Three PRs.
  - PR1 vendors the Bend source tree and carries the origin plan.
  - PR2 adds the example cell's `SPEC.bend` and `LAWS.bend` with no implementation, per origin KD9, and carries this plan.
  - PR3 builds the toolchain, the Boa crates and gate, the proved-cell family and the example cell's proofs.

  Agents author all three, and the lead merges them after review.

---

## Product Contract

### Summary

New packages let a Bend-proved domain core run as an ordinary `effect-cell-types` workflow. One build command proves the cell, compiles it, gates the compiled JavaScript in Boa, and generates branded types, Effect Schema codecs and the `Sandwich` wiring. An example lifecycle cell proves the whole path end to end. `effect-cell-types` and its consumers are not touched.

### Problem Frame

The origin plan sets the endgame: Bend is the only source of domain decisions, shells are generated, and Boa gates compiled cores. Its Phase 0 answers feasibility questions with throwaway spikes, and its later phases rebuild `effect-cell-types` in place. Both paths delay the first proved decision a TypeScript caller can actually use, and rebuilding in place puts the library's two current consumers (`trace-spec` and `differential-spec`) at risk. This MVP answers the same feasibility questions by building the thinnest production path beside the existing library, so every answer arrives as working, tested code. That path's only contact with existing code is that it depends on the library.

### Key Decisions

- **The MVP ships as new packages and crates only; `effect-cell-types` is a dependency and is never edited.** Governs R1, R2. (session-settled: user-directed — chosen over rebuilding `effect-cell-types` in place as the origin plan's Phase 1 does: existing consumers must not break)
- **The MVP takes over the origin plan's Phase 0 feasibility answers, except those this plan defers.** Those answers come from production units instead of spikes. The origin's go/no-go criteria become this plan's stop conditions S1–S5, and the answers are recorded as one learning (U10). Governs R10. (session-settled: user-approved — chosen over a separate spike phase before any package work: spikes would be thrown away, and the questions are the same)
- **The MVP narrows origin KD4's gates.** Boa's WebAssembly build is proved by compiling, with no WebAssembly leg in the differential run. The fuel and memory gate uses the run limits upstream Boa already exposes. Governs R7, R8, R9. (session-settled: user-approved — chosen over all four KD4 gates in full inside the MVP: a WebAssembly leg and a fuel and memory profile need engine work and a WebAssembly runner the MVP does not otherwise need)
- **The origin plan's other Key Decisions carry over unchanged.** That covers Bend as the only source, Boa from public upstream under `crates/` and absent at runtime, WebAssembly allowed, no runtime code loading, and `SPEC.bend` and `LAWS.bend` in their own PR. Those decisions are owned in the origin plan and not restated here.

### Requirements

**Compatibility**

- R1. `packages/effect-cell-types` has no source, export, dependency or version change. `trace-spec` and `differential-spec` build and test unchanged.
- R2. The MVP adds only new workspace packages under `packages/proved-cell/` and new Rust crates under `crates/`. No published package lists Boa or any `crates/` artifact as a runtime dependency.

**From proved Bend to TypeScript**

- R3. A cell is a directory holding `SPEC.bend`, `LAWS.bend`, `main.bend`, `PROOF.bend` and a small wiring manifest. One build command turns it into TypeScript, and fails unless `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`.
- R4. The build emits:
  - the compiled core as `.mjs`;
  - branded TypeScript types;
  - Effect Schema codecs;
  - a `Workflow.make` value and a `Sandwich.named` shell for `effect-cell-types`.

  Cell authors write no TypeScript decision logic, and the only TypeScript they write is straight-line read and write adapters.
- R5. The generated codecs reject at the boundary every value the Bend types do not admit. That covers:
  - out-of-range numbers, including 64-bit values above `Number.MAX_SAFE_INTEGER`;
  - unknown variant tags;
  - lists and strings longer than the cell's declared size cap.
- R6. Generated types make illegal states unwritable. Calling a lifecycle step from the wrong state, or building a constrained value without its codec, fails to compile.

**Build gates**

- R7. The build fails when the compiled core:
  - uses a JavaScript construct outside the set Bend's emitter produces;
  - touches a host global, the clock, randomness, `eval`, `Function` or `Intl` in an empty Boa realm;
  - exceeds Boa's loop, recursion or stack limits on inputs of the largest size the codecs allow.
- R8. The build runs the core on at least 1,000 seeded inputs on Bend native, Boa native and Node, and fails on any difference.
  - The inputs include boundary values and 64-bit values above `Number.MAX_SAFE_INTEGER`.
  - Outputs are compared in one canonical encoding.
- R9. The Boa engine crates build for the native target and for `wasm32-unknown-unknown` inside the repo's existing merge-queue gate.

**Proving slice and toolchain**

- R10. An example cell runs end to end through a `Sandwich` in TypeScript tests. It models a DMMF lifecycle with:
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

- KTD1. **A proved cell plugs into `effect-cell-types` through `Workflow.make` and `Sandwich.named`.** The generated `decide` is complexity 1: it calls the compiled core, and the runtime's codecs turn Bend's result tags into `Result`. This keeps the repo's rule that production cells use `effect-cell-types` contracts, and reuses its handle, scope and handler-exhaustiveness checks without editing them. Governs R1, R4.
- KTD2. **Bend comes from the public `systemfsoftware/bend` fork at one pinned commit.** It is a flake input exposing `bend-with-bendtt`, and the vendored `repos/bend` tree is the same commit, so source reads under REPO-W4 match the compiler that runs. That pinned build already carries the exact Lean kernel the verdict needs. Two alternatives were rejected:
  - Upstream `bendlang/bend` v2.0.40 through its install script fetches the Lean kernel into `$HOME` at first run, outside Nix, which breaks R11.
  - Upstream's own flake ships no lock file and no pinned Lean kernel, so the verdict's kernel is not reproducible.

  Governs R3, R11.
- KTD3. **Rust comes from `rust-overlay`, driven by a root `rust-toolchain.toml`** listing the stable channel, `clippy`, `rustfmt` and the `wasm32-unknown-unknown` target. The gate tool is a flake package built with `makeRustPlatform` from the committed `Cargo.lock` and added to the dev shell. Nix fetches the crates.io dependencies `Cargo.lock` names, so no build downloads outside Nix. A flake check builds `boa_engine` for `wasm32-unknown-unknown` with U3's recorded feature set. This follows `comment-checker`. Governs R9, R11.
- KTD4. **Boa's engine crates are copied, not subtree-merged, from `boa-dev/boa` tag `v0.22` into `crates/`.** The upstream tag and commit are recorded in the workspace `Cargo.toml` metadata. The copy covers `boa_ast`, `boa_engine`, `boa_gc`, `boa_interner`, `boa_macros`, `boa_parser` and `boa_string`, plus `boa_icu_provider` only if `boa_engine` cannot build without it. Under REPO-O1 the crates are owned outright, and KD5 of the origin plan overrides SF-SHP-8 for them. Governs R2, R9.
- KTD5. **Generated files are build products, not committed.** Each cell package runs a package-level `generate` turbo task that `build`, `typecheck` and `test` depend on. Generation runs on every gate, so the output cannot drift from its source and no regenerate-and-diff check is needed. Governs R3, R4.
- KTD6. **Every number at a cell boundary is a fixed-width Bend type, never `Nat`.** Bend 2.0.40 has no 64-bit integer (`repos/bend/README.md`: Nat, U32 and F32 only), so a 64-bit value is a record of two `U32` words in Bend. It crosses as branded `bigint`, and narrower fixed-width values cross as branded `number`. Codecs copy arrays in both directions so the FFI's in-place mutation cannot reach caller data. How Bend 2.0.40 represents 64-bit values is discovered in U5, and failing that triggers S1. Governs R5, R10.
- KTD7. **Gates run inside the generator's build of each cell.** They run as part of the consuming package's turbo tasks, so the existing build, lint, typecheck and test merge condition runs them. The Boa native and WebAssembly builds and the gate crate's tests run as flake outputs (KTD3). The existing Nix merge condition builds every flake output a diff changes. There is no new CI job and no Mergify change. Governs R7, R8, R9.
- KTD8. **Generated TypeScript types come only from Bend's own type surface.** That is the BendTT output or a compiler type listing, whichever Bend 2.0.40 offers. The wiring manifest names only the cell, its states and its adapters, never field types, so no hand-kept copy of the Bend types exists. If neither surface is machine-readable, the build stops under S3. Governs R4, R6.
- KTD9. **The Bend-native leg of the differential uses a generated Bend harness** that embeds the seeded cases, runs natively, and prints one canonical encoding. The Node and Boa legs print the same encoding, and the gate compares bytes. Governs R8.
- KTD10. **The run-limit gate uses Boa's upstream runtime limits** on loop iterations, recursion depth and stack size. Each limit hit maps to a typed gate error, never a host crash. U4 confirms these limits from the copied `boa_engine` source before relying on them. Governs R7.

### High-Level Technical Design

The cell build pipeline, run by `proved-cell-codegen` for each cell:

```mermaid
flowchart TB
  CELL["cell dir: SPEC.bend, LAWS.bend,<br/>main.bend, PROOF.bend, wiring manifest"] --> VERDICT{"bend PROOF.bend --verdict"}
  VERDICT -->|fails| STOP1["build fails"]
  VERDICT -->|ALL PROOFS CHECK| COMPILE["bend: core.mjs + native harness"]
  COMPILE --> TYPES["read Bend type surface (KTD8)"]
  TYPES --> GEN["emit branded .d.mts, Schema codecs,<br/>Workflow.make value, Sandwich.named shell"]
  COMPILE --> G1{"gate 1: JS subset<br/>(boa_parser AST)"}
  G1 --> G3{"empty realm + run limits<br/>on max-size inputs"}
  GEN --> CASES["seeded cases from codec arbitraries"]
  CASES --> DIFF{"differential: Bend native,<br/>Boa native, Node"}
  G3 --> DIFF
  DIFF -->|identical| OUT["generated/ ready for build and tests"]
  G1 -->|violation| STOP2["build fails"]
  G3 -->|violation| STOP2
  DIFF -->|divergence| STOP2
```

The dependency shape. Boa appears only at build time:

```mermaid
flowchart LR
  EX["proved-cell-example (private)"] --> RT["proved-cell (runtime)"]
  EX -. build-time .-> CG["proved-cell-codegen"]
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
  boa_ast/ boa_engine/ boa_gc/ boa_interner/ boa_macros/ boa_parser/ boa_string/
  boa_cell_gate/
packages/proved-cell/
  proved-cell/            runtime anchor (published)
  proved-cell-codegen/    generator and build command (published)
  proved-cell-example/    example lifecycle cell (private)
    cell/                 SPEC.bend LAWS.bend main.bend PROOF.bend cell.manifest.json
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
  - `rustc --print target-list` includes `wasm32-unknown-unknown`, and its standard library is installed.

### U3. Copy Boa's engine crates

- **Goal:** Boa is first-party code that builds natively and for WebAssembly.
- **Requirements:** R2, R9, KTD4. Stop condition S5.
- **Dependencies:** U2.
- **Files:** `crates/boa_ast/`, `crates/boa_engine/`, `crates/boa_gc/`, `crates/boa_interner/`, `crates/boa_macros/`, `crates/boa_parser/`, `crates/boa_string/` (and `crates/boa_icu_provider/` only if needed), `Cargo.toml` workspace dependencies and `[workspace.metadata]`.
- **Approach:**
  1. Copy each crate at tag `v0.22`, keeping upstream's MIT license file.
  2. Rewrite intra-Boa dependencies to workspace path dependencies.
  3. Record the upstream tag and commit in workspace metadata.
  4. Find the smallest feature set that builds `boa_engine` for `wasm32-unknown-unknown`, and record it in the workspace dependency declaration.
  5. Leave engine source unedited in this unit.
- **Test expectation:** Boa's own unit tests come along with the crates. No new tests, because the build is the proof.
- **Files (flake):** a `flake.nix` check `boa-engine-wasm32` that builds `boa_engine` for `wasm32-unknown-unknown` with the recorded feature set (KTD3).
- **Verification:**
  - Building `boa_engine` succeeds for the host target.
  - `nix build .#checks.<system>.boa-engine-wasm32` succeeds.
  - If the WebAssembly build needs engine edits larger than one PR, stop under S5.

### U4. The `boa-cell-gate` crate and command line tool

- **Goal:** One build-time tool runs gate 1 (JavaScript subset), the empty-realm and run-limit checks, and the Boa leg of the differential, each failing with a typed error.
- **Requirements:** R7, R8, R9, KTD7, KTD10.
- **Dependencies:** U3. The subset allowlist also needs U5's emitter record.
- **Files:** `crates/boa_cell_gate/Cargo.toml`, `crates/boa_cell_gate/src/` (library and binary), `crates/boa_cell_gate/tests/` with fixture `.mjs` files, plus the `flake.nix` package output `boa-cell-gate` and its dev shell entry.
- **Approach:**
  1. **Subset check:** parse with `boa_parser` and walk the AST against an allowlist of node kinds and global identifiers. The allowlist comes from Bend's JavaScript emitter in `repos/bend` (or the fork source until PR1 merges), cross-checked against the example core's output.
  2. **Execution:** run in a realm whose global object holds only the ECMAScript intrinsics the core uses. Remove `Date`, `Math.random`, `eval`, `Function`, `Intl` and host objects.
  3. **Run limits:** set loop, recursion and stack limits from `boa_engine`'s runtime limits after confirming them in `crates/boa_engine` (KTD10).
  4. **Cases mode:** read newline-delimited canonical inputs and print canonical outputs, which is the Boa leg of R8.
- **Execution note:** Write the failing fixtures first. Each one must end in a typed gate error, never a panic or hang.
- **Test scenarios:**
  - A fixture using only allowed constructs passes the subset check.
  - A fixture containing `new Date()`, `Date.now()`, `Math.random()`, `eval("1")`, `Function("return 1")` or `Intl.DateTimeFormat` fails each check with an error naming the construct.
  - A fixture reaching `globalThis` and enumerating its keys sees no host globals.
  - `while(true){}` ends with a loop-limit error, unbounded recursion ends with a recursion-limit error, and neither leaves the process hung or crashed.
  - A deeply nested input within the declared size cap completes under the limits.
  - Cases mode prints byte-identical output on two runs with the same input.
- **Verification:**
  - `nix build .#boa-cell-gate` succeeds on both flake systems and runs the crate's tests in its check phase.
  - The tool is on `PATH` in the dev shell.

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

- **Goal:** A small published runtime turns a compiled core plus its generated codecs into an `effect-cell-types` workflow, and owns the boundary codecs every cell shares.
- **Requirements:** R1, R4, R5, R6, KTD1, KTD6.
- **Dependencies:** U5's representation answers.
- **Files:**
  - `packages/proved-cell/proved-cell/package.json`, `tsdown.config.ts`, `oxlint.config.ts`, `vitest.config.ts`;
  - `src/mod.ts`, `src/ProvedWorkflow.ts`, `src/BendCodec.ts`;
  - `test/BendCodec.test.ts`, `test/ProvedWorkflow.test.ts`, `test/types.tst.ts`;
  - `.changeset/` entry.
- **Approach:**
  - `ProvedWorkflow` wraps a core function with command, decision and error schemas and calls `Workflow.make`. Its `decide` stays complexity 1.
  - `BendCodec` provides the shared codecs:
    - Bend's tagged `{$:...}` variants to and from Effect tagged unions;
    - cons lists to and from arrays, with a size cap;
    - 64-bit integers to and from branded `bigint`, and narrower fixed-width integers to and from branded `number` (KTD6);
    - bounded strings.

    Every codec copies arrays.
  - `effect-cell-types` is a peer dependency, and nothing in it changes (R1).
- **Patterns to follow:**
  - `packages/schema/effect-schema-discovery` for the build layout;
  - `packages/trace/trace-taxonomy` for tstyche and fast-check tests;
  - `effect-cell-types`' `oxlint.config.ts` preset and its `effect-schema-vite` law setup.
- **Test scenarios:**
  - Round trip: every codec decodes what it encodes, as a property over generated values.
  - Rejection: a value one past each bound fails to decode with a typed issue. That includes a 64-bit value above 2^53−1, a list over its cap, a string over its cap and an unknown `$` tag.
  - Isolation: mutating the array handed to the core leaves the caller's array unchanged.
  - Workflow: a stub core returning a Bend `Ok` gives a `Result` success, and one returning `Err` gives a typed failure.
  - Types (tstyche): a decision value cannot be built without its codec, and passing a submitted-state command to a drafted-only step fails to compile.
- **Verification:** `pnpm --filter @systemfsoftware/proved-cell test`, `typecheck` and `lint` pass, and `attw --pack` reports no problems.

### U7. The `proved-cell-codegen` package

- **Goal:** One command builds a cell directory into generated TypeScript and runs every gate, failing the build on any proof, gate or differential failure.
- **Requirements:** R3, R4, R5, R7, R8, KTD5, KTD7, KTD8, KTD9.
- **Dependencies:** U4, U5, U6.
- **Files:**
  - `packages/proved-cell/proved-cell-codegen/package.json`, `tsdown.config.ts`, `oxlint.config.ts`, `vitest.config.ts`;
  - `src/mod.ts`, `src/cli.ts`, `src/BendTypes.ts`, `src/Emit.ts`, `src/Gates.ts`, `src/Differential.ts`;
  - `test/fixtures/` (a minimal two-state cell), `test/Emit.test.ts`, `test/Gates.test.ts`;
  - `.changeset/` entry.
- **Approach:**
  1. Run `bend --verdict`, then compile to `.mjs` and native.
  2. Read the type surface U5 identified, and emit the generated files.
  3. Run `boa-cell-gate` for the subset check, then the empty realm and run limits on inputs at each size cap.
  4. Generate at least 1,000 seeded cases from the codecs' arbitraries plus explicit boundary values, and compare the Bend-native harness, Node and Boa outputs byte for byte.
  5. Missing `bend` or `boa-cell-gate` on `PATH` is a typed error naming the dev shell.
- **Test scenarios:**
  - The fixture cell builds and emits types, codecs, a workflow and a shell that typecheck.
  - The fixture with a `.mjs` patched to call `Date.now()` fails the subset gate and names the construct.
  - The fixture with a law broken fails at the verdict and emits nothing.
  - A differential run over a fixed seed is reproducible: the same cases come out in the same order.
  - The fixture with a patched `.mjs` whose output differs from the native harness on one boundary case fails and prints that input.
  - Missing `bend` on `PATH` fails with the dev-shell message.
- **Verification:** The package tests pass in the dev shell, and the example package (U8) builds through this command.

### U8. The `proved-cell-example` package

- **Goal:** The example cell is used from TypeScript through a real `Sandwich`, proving the whole path and the type guarantees.
- **Requirements:** R6, R8, R10, R1.
- **Dependencies:** U7.
- **Files:** `packages/proved-cell/proved-cell-example/package.json` (private), `turbo.json` (the package-level `generate` task), `src/adapters.ts`, `src/mod.ts`, `test/lifecycle.test.ts`, `test/types.tst.ts`, `test/downstream/` (an unannotated consumer compile).
- **Approach:** In-memory read and write adapters, each straight-line, feed the generated `Sandwich.named` shell. The tests drive the lifecycle through the shell.
- **Test scenarios:**
  - Submitting then approving a drafted order with valid lines ends in the approved state and emits the approved event, with the timestamp carried through.
  - Approving a drafted order is rejected by the decision as a typed error, and no write happens.
  - An over-cap line list or an over-cap 64-bit amount is refused at decode, before the core runs.
  - A timestamp above 2^53−1 survives the trip through the shell unchanged.
  - Types: calling the approve step on a drafted-state value fails to compile.
  - The downstream compile without annotations succeeds, so the generated declarations are portable.
- **Verification:** `pnpm --filter proved-cell-example test` passes. `trace-spec` and `differential-spec` tests pass with no diff under `packages/effect-cell-types`.

### U10. Record the Phase 0 answers

- **Goal:** A Phase 1 planner can read every feasibility answer the MVP settled, and every stop condition's outcome, from one committed learning.
- **Requirements:** R10, Success Criteria. Stop conditions S1–S5.
- **Dependencies:** U3, U4, U5, U7.
- **Files:** one learning under `docs/solutions/`, written with `ce-compound`.
- **Approach:** Record, each with the evidence that settled it:
  - how Bend 2.0.40 represents 64-bit values;
  - whether the spec split works;
  - which type surface drives generation;
  - the JavaScript constructs Bend emits, and its stack behaviour;
  - the Boa runtime limits used;
  - the WebAssembly feature set;
  - the outcome of each stop condition.

  The deferred answers (fuel, allocation, the WebAssembly differential leg, `Intl`) are named as open.
- **Test expectation:** none, because this is a documentation record.
- **Verification:** The learning exists on the branch and cites the code or command behind each answer.

---

## Verification Contract

| Check                             | Command                                                                                                                       | Proves                                                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Repo gate                         | `pnpm check:local`                                                                                                            | formatting, lint, build, typecheck and tests for every changed package, including the generate task and gates |
| Boa native and WebAssembly builds | `cargo build -p boa_engine` and `nix build .#checks.<system>.boa-engine-wasm32` (CI builds changed flake outputs)             | R9                                                                                                            |
| Gate package on both systems      | `nix build .#boa-cell-gate`, which runs the crate tests (CI matrix covers both systems)                                       | R7 fixtures, R9                                                                                               |
| Dev shell toolchain               | inside `nix develop`: `bend --version`, `rustc --print target-list`, `boa-cell-gate --version`                                | R11                                                                                                           |
| No Boa at runtime                 | the packed `package.json` of `proved-cell` and `proved-cell-codegen` lists no Boa or `crates/` dependency                     | R2                                                                                                            |
| Scoped package tests              | `pnpm --filter <package> test` for each of the three new packages                                                             | R4–R8, R10                                                                                                    |
| Proofs                            | `bend PROOF.bend --verdict` in the example cell (also run by the generate task)                                               | R3, R10                                                                                                       |
| Compatibility                     | `pnpm --filter trace-spec test`, `pnpm --filter differential-spec test`, and an empty diff under `packages/effect-cell-types` | R1                                                                                                            |
| CI                                | `gh pr checks --watch --fail-fast`                                                                                            | REPO-D1                                                                                                       |

Run only scoped package tests locally, never the full suite (SF-WRK-4). Mutation runs stay in CI (REPO-D3).

---

## Definition of Done

- Every requirement R1–R11 is shown by a check in the Verification Contract, or a stop condition S1–S5 has fired and is reported with its evidence.
- PR1 is merged with a merge commit, and PR2 and PR3 by squash, all green in the merge queue.
- The U10 learning records every Phase 0 answer the MVP settled, and the outcome of each stop condition.
- `.changeset/` entries exist for `proved-cell` and `proved-cell-codegen`, whose bodies state consumer-visible facts only.
- No code from abandoned approaches remains in the diff, and no committed generated files exist.
- `packages/effect-cell-types` is byte-identical to its state on `main` before PR3.
