---
title: Bend 2.0.40 answers the proved-cell feasibility questions without a spike
date: "2026-12-06"
category: design-patterns
module: proved-cell
problem_type: design_pattern
component: bend
symptoms:
  - "A planner cannot tell from the language whether 64-bit domain values, the spec split, a machine-readable type surface, or Boa's runtime limits are usable"
  - "The compiled JavaScript shape and the proof kernel's limits are undocumented in the repository"
root_cause: missing_design
resolution_type: documentation
severity: low
---

# Bend 2.0.40 answers the proved-cell feasibility questions without a spike

## Problem

The proved-cell plan needed Phase 0 answers before committing to Bend as the only source of domain decisions. The questions were whether Bend carries 64-bit values, whether `SPEC.bend` and `LAWS.bend` can live apart from the implementation, whether a machine-readable type surface drives generation, what JavaScript the emitter produces, and which runtime limits Boa exposes.

## Answers

### 64-bit values

Bend 2.0.40 has no 64-bit integer. `Base` offers `Nat`, `U32` and `F32` only. The example cell carries a 64-bit stamp as two `U32` words in `Spec.Stamp`, and the runtime codec `U64FromStamp` maps the `{ hi, lo }` wire pair to a branded `bigint`. The `approve_gate` and `reject_gate` laws are universal over that pair, so the timestamp property is proved, not assumed. The 64-bit value above `Number.MAX_SAFE_INTEGER` survives the codec round trip.

### The spec split

`SPEC.bend` holds types, predicates and step signatures; `LAWS.bend` holds eight universal claims; `main.bend` implements the steps; `PROOF.bend` proves every law. `main.bend` imports the spec module, `LAWS.bend` imports both, and `PROOF.bend` imports the laws. `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`. No implementation detail leaks into the spec: the spec has no function bodies, and the proofs are the only place a witness is unpacked.

A law that computes a `Bool` from an abstract value cannot be proved by matching that value. The implementation therefore passes each verdict to a step as an explicit `Bool` parameter, and a proof quantifies the verdict as a variable with a `Holds` hypothesis and an equality to the computed term. Each refusal branch then either has a witness it can use or a witness of `Empty` it can match away.

### The type surface

`bend main.bend -o file.bendtt` writes BendTT, the elaborator's own type surface. Its `.arms` lines give each constructor's arity and field types as a Σ chain, but they erase the constructor's field labels. The compiled `.mjs` carries those labels in its constructor literals. Generation therefore reads the field types from BendTT and the field labels from the emitted module, both compiler outputs; it needs neither a hand-written Bend parser nor a hand-maintained copy of the types.

### The JavaScript constructs

The emitted `.mjs` for the example uses function declarations, arrow and function expressions, object literals with `$` tags, `new Uint32Array`, `new Float32Array`, `Math.trunc`, `Math.abs`, `Math.fround` and `Math.sign`. It uses no `Date`, `Intl`, `eval`, `Function`, class or `with`. Recursion is compiled into its own loop and closure runtime (`run_loop`, `run_clo`), so the emitter does not rely on the JavaScript call stack for every Bend recursion.

### Boa's runtime limits

The copied `boa_engine` exposes `RuntimeLimits` with `loop_iteration_limit`, `recursion_limit` and `stack_size_limit` accessors and setters. The gate sets 1,000,000 loop iterations, 256 recursion frames and 16,384 stack slots. Exceeding one surfaces as a `RuntimeLimitError` whose message names the limit, and the gate maps it to a typed limit error rather than letting the process hang or crash.

### The WebAssembly feature set

`boa_engine` builds for `wasm32-unknown-unknown` with default features off and the `js` feature on. `js` enables `getrandom/wasm_js`, without which `getrandom` refuses the unknown target at compile time. The feature set lives in the flake's `boa-engine-wasm32` check.

## Stop conditions

- S1, no 64-bit timestamp law: not fired; the stamp is two `U32` words and the gate laws are proved.
- S2, the spec cannot live apart: not fired; the four files coexist and the verdict passes.
- S3, no machine-readable type surface: not fired; BendTT and the emitted module together supply types and labels.
- S4, unexplained differential divergence: not evaluated in this record; the differential run is not yet built.
- S5, WebAssembly needs engine edits: not fired for the recorded feature set.

## Open answers

A per-instruction fuel budget, an allocation cap, a peak-memory readout, the WebAssembly leg of the differential run, and a no-`Intl` against UTC-only comparison remain open. They need engine work or a WebAssembly runner the MVP does not otherwise use.
