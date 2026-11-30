---
title: Shipped decision sandbox with per-module in-source semantics; repository CI check unbuilt at G1.e
date: "2026-11-30"
module: systemfsoftware
problem_type: tooling_decision
component: packages/decision-sandbox
severity: high
applies_when:
  - Deciding whether decision code can be proved capability-free by running it in an engine without host capabilities
  - Choosing an embedded JavaScript engine for a CI check or an adoptable sandbox package
  - A QuickJS context must evaluate an ES module whose graph mixes live and dead in-source test blocks
root_cause: quickjs_engine_faults_on_the_dynamic_import_the_live_block_requires
resolution_type: package_published_with_gate_no_go
related_components:
  - "@systemfsoftware/decision-sandbox"
  - "@systemfsoftware/effect-cell-types"
  - "@systemfsoftware/vitest"
  - "@systemfsoftware/trace-spec"
tags:
  - decision-sandbox
  - quickjs
  - purity
  - bundling
  - top-level-await
  - gate
  - published-package
---

# Shipped decision sandbox with per-module in-source semantics; repository CI check unbuilt at G1.e

## Context

Purity cannot be established by reading code: bundle a decision together with the tests that reach it, then run them in an engine where the clock, randomness, the network, the process and Node built-ins do not exist. The plan's first unit deletes `Cell.orElse` and `Cell.match`; the second builds a harness and measures five gates that decide whether a repository CI check is worth building.

Three requirements shape the deliverable:

- The sandbox must evaluate in-source `import.meta.vitest` blocks, because those blocks are where a module's own property tests live; capability globals and Node built-ins must throw when used rather than be rejected at bundle time, because a decision may import a pure helper from a module that also imports I/O.
- The package must be usable by adopters outside this repository, so it ships as `@systemfsoftware/decision-sandbox` rather than private tooling.
- The in-source flag is live only in the module the runner treats as the test file; every imported module sees it `undefined`. A run therefore has exactly one live module — its subject — and a run of an external test file has no live block anywhere in its graph. The earlier measurement defined the flag for the whole graph, a configuration the runner never produces; its crash is kept below as a finding rather than as G1.d's verdict.

## Alternative engines

| Option                                             | Why it was considered                                                                                                 | Measured?                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| QuickJS through `quickjs-emscripten`               | Separate engine with no host objects, so absent capabilities are absent by construction; chosen first for that reason | Yes, both shipped builds                                  |
| SES `Compartment` in Node                          | Native speed, same engine as production; whether it blocks `Date.now` and `Math.random` by default is unverified      | No; it is the stated fallback only if the cost gate fails |
| A fresh `node:vm` context                          | Fast                                                                                                                  | No; not a security boundary and host objects can leak     |
| Deno with every permission denied                  | Blocks I/O                                                                                                            | No; it does not block the clock or randomness             |
| A separate V8 isolate (`isolated-vm` or `workerd`) | Strong isolation                                                                                                      | No; heavy native dependency                               |

## The published package

The shipped package keeps every input explicit instead of embedding this repository's layout: the entry, esbuild resolve conditions, module aliases, defines, the run global, the live module, the timeout and extra host modules are all caller inputs. A test framework is bridged in with an alias, never assumed.

The live-module rule is the package's own contract: `bundle` reads the live module, transforms it once on the host with `import.meta.vitest` defined as `true`, and serves those transformed contents from an esbuild `onLoad` callback, while the build's global define makes the flag `undefined` everywhere else. Passing `import.meta.vitest` in the caller's define is refused, because the sandbox owns that flag.

Local verification of the published package:

- thirteen fixture scenarios pass, including the three that pin the per-module rule: a subject that imports a second module with its own block runs its own block and not the imported one; the imported module runs its block only when it is itself the subject; neither runs when the run is an external file with no subject;
- capability denials name the capability: `Date.now`, `Math.random`, a `node:fs` export, and `process` reached through the `Function` constructor;
- a pure helper imported from a module that also imports `node:fs` runs;
- the build generates `exports` and the `decision-sandbox` bin; the CLI's `--help` exits 0, a pure entry prints the value 42 and exits 0, and a clock-reading entry exits 1 naming `Date.now`.

## Measurement harness

A scratch harness called the package's promise API with this repository's wiring:

- conditions `@systemfsoftware/source`;
- aliases mapping `@systemfsoftware/vitest` and `vitest` to a harness that wires the fork's real property engine, supplies the seed and run count, fixes the clock, seeds `Random`, and finalises the impostor ledgers;
- the entry module as the run subject, so exactly one in-source block is live;
- defines carrying the seed, run count and subject path.

Two arms measure each module: a **stub** arm aliases `@systemfsoftware/vitest` to a harness whose `it` only records names, so the arm answers "does the module's own code evaluate and register its block"; an **engine** arm aliases the real engine harness and executes the registered properties at one run per property with a bounded deadline. The pump reports which side of a deadline fired: a promise left pending with an empty job queue, or a job queue that never drains.

Measurements are local: Linux x64, Bun 1.4.5, esbuild 0.28.2, `quickjs-emscripten` 0.31.0. They are not hosted-runner numbers.

## Gate G1

| Gate                | Result                                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1.a Parity         | Go (local)                              | The settle-remote-read property file as subject at seed 12345 and 100 runs per property: sandbox 7 of 7 pass; bundle 1,351,192 bytes, load 436 ms, run 11,467 ms, wall 12.4 s. Node baseline at `PROPERTY_SEED=12345 PROPERTY_RUNS=100` through the trace-spec package: 7 of 7 pass, 1.60 s test duration.                                                                                                        |
| G1.b Discrimination | Go (local)                              | Three plants inside `settleRemoteRead`'s decision: `Date.now()`, `Math.random()`, and a `node:fs` `existsSync` call. Each sandbox run reports falsified properties and records the throw naming the capability (`sandbox: Date.now is unavailable…`, `sandbox: Math.random is unavailable…`, `sandbox: node:fs.existsSync is unavailable…`). Each planted file passes 7 of 7 properties in Node at the same seed. |
| G1.c Cost           | Local ratio only; hosted-runner pending | Settle subject: sandbox run phase 11.5 s against Node's 1.60 s vitest duration, about 7×. Eight production decision graphs, bundle plus load plus run: 2.1 s total (bundle 1.34 s, load 0.71 s, run 12 ms). Hosted-runner measurement pending.                                                                                                                                                                    |
| G1.d Engine         | Go (local)                              | All eight production decision graphs bundle, load and run with the per-module rule: 769,744 to 818,682 bytes each, every run returning. No engine crash.                                                                                                                                                                                                                                                          |
| G1.e Sandbox gaps   | No-go                                   | Of 20 modules carrying a live block, none reaches a capability layer intact: 13 hang in a dynamic import, 3 fault with `stack underflow`, 3 fail to build against the harness surface, 1 calls a deleted timer. The table below names each module, its class and its measured cause. No allowlist is permitted.                                                                                                   |

### G1.e sweep, one row per block-bearing module

"Kind" is the repository's own split: decision code is a `*.schema.ts` or `*.workflow.ts` under `src/`; the rest are shell or runtime modules whose block exercises effects. Stub arm = block live, no property executed. Engine arm = properties executed at one run each with a 10 s deadline.

| Module (package, file)                                        | Kind          | Stub arm                                                                                  | Engine arm                              | Class                    |
| ------------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------ |
| `effect-cell-types`, CommandRejected.schema.ts                | decision code | registers 1 property, 176,686 B, 324 ms                                                   | pending promise, empty queue, 10,265 ms | dynamic-import hang      |
| `runner`, error.schema.ts                                     | decision code | registers 2 properties, 739,387 B, 105 ms                                                 | pending promise, empty queue, 10,063 ms | dynamic-import hang      |
| `runner`, provided.schema.ts                                  | decision code | registers 1 property, 721,004 B, 91 ms                                                    | pending promise, empty queue, 10,071 ms | dynamic-import hang      |
| `runner`, replay.schema.ts                                    | decision code | registers 4 properties, 863,168 B, 138 ms                                                 | pending promise, empty queue, 10,074 ms | dynamic-import hang      |
| `trace-spec`, IncompleteObservationError.schema.ts            | decision code | registers 1 property, 712,763 B, 242 ms                                                   | pending promise, empty queue, 10,268 ms | dynamic-import hang      |
| `trace-spec`, TraceGraph.schema.ts                            | decision code | registers 5 properties, 751,824 B, 317 ms                                                 | pending promise, empty queue, 10,213 ms | dynamic-import hang      |
| `effect-cell-types`, Sandwich.ts                              | runtime       | `stack underflow` at load, 218 ms                                                         | same fault                              | engine fault at load     |
| `effect-schema-law`, recursion-laws.ts                        | runtime       | `stack underflow` at load, 396 ms                                                         | same fault                              | engine fault at load     |
| `effect-schema-recursion-budget`, recursion-budget-runtime.ts | runtime       | `stack underflow` at load, 364 ms                                                         | same fault                              | engine fault at load     |
| `effect-spec-runtime`, KernelCase.ts                          | runtime       | build error: no export `vitestTestContextKey`, no export `chai`                           | same                                    | harness surface gap      |
| `effect-spec-runtime`, Register.ts                            | runtime       | build error: no exports `describe`, `vitestTestContextKey`, `chai`                        | same                                    | harness surface gap      |
| `effect-spec-runtime`, TaskRef.service.ts                     | runtime       | build error: no export `vitestTestContextKey`                                             | same                                    | harness surface gap      |
| `effect-schema-law`, RuleOfSchemas.ts                         | runtime       | `ReferenceError: 'setTimeout' is not defined` raised while evaluating fast-check's module | same, raised through the run            | deleted-timer capability |
| `effect-sim-kernel`, Pct.ts                                   | runtime       | registers 3 properties, 962,032 B, 169 ms                                                 | pending promise, empty queue, 10,098 ms | dynamic-import hang      |
| `effect-sim-kernel`, Profile.ts                               | runtime       | pending promise, empty queue, 10,208 ms                                                   | pending promise, empty queue, 10,366 ms | dynamic-import hang      |
| `effect-sim-kernel`, Unobserved.ts                            | runtime       | registers 1 property, 824,959 B, 115 ms                                                   | pending promise, empty queue, 10,075 ms | dynamic-import hang      |
| `trace-spec`, Rel.ts                                          | runtime       | registers 11 properties, 933,138 B, 690 ms                                                | pending promise, empty queue, 10,384 ms | dynamic-import hang      |
| `trace-spec`, tempo-trace-store.ts                            | runtime       | registers 1 property, 907,742 B, 390 ms                                                   | pending promise, empty queue, 10,276 ms | dynamic-import hang      |
| `trace-taxonomy`, Span.ts                                     | runtime       | registers 2 properties, 199,775 B, 204 ms                                                 | pending promise, empty queue, 10,298 ms | dynamic-import hang      |
| `trace-taxonomy`, Taxonomy.ts                                 | runtime       | registers 1 property, 200,946 B, 66 ms                                                    | pending promise, empty queue, 10,100 ms | dynamic-import hang      |

### What each class means

**Dynamic-import hang, 13 modules (6 of them decision code).** Every block reaches its test surface with `await import('@systemfsoftware/vitest')`, deliberately dynamic so the published graph stays clean. In the sandbox that import is the failure: the module's own code and block registration complete in 66–690 ms under the stub harness, and then the engine arm stops inside a pending promise with an empty job queue. Reproduced minimally outside the repository's modules: `await import()` of a two-line module settles in 172 ms, while `await import()` of the engine harness or of `effect` leaves the same pending promise or faults with `stack underflow`, and the same harness imported statically loads and executes a full property file (7 of 7 at one run per property in 997 ms). The stub arm's timed results rule out "a slow test": property count is already one per property, and the deadline is 10 s.

**Engine fault at load, 3 modules.** Bundles are 2,417,176–2,534,121 bytes with the harness aliased and 3,150,669–3,455,107 bytes without, and each faults with `stack underflow (op=112, pc=768)` before any block code runs. Resolving their imports through built output instead of `@systemfsoftware/source` does not change the fault, so the trigger is graph size, not the in-source blocks the source condition carries.

**Harness surface gap, 3 modules.** These bundle against the real test framework and import names the harness does not re-export (`describe`, `chai`, `vitestTestContextKey`). The build failure is the harness's surface being narrower than `vitest`; it is fixable by exporting those names from the harness and is not an engine limit.

**Deleted-timer capability, 1 module.** The block's evaluation pulls fast-check's module initializer, which calls `setTimeout`; the prelude deletes timers, and the throw names `setTimeout`. The block needs a timer the sandbox refuses by design.

### Restated count

Of the 20 block-bearing modules, **6 are decision code a purity check must run** — `CommandRejected.schema.ts`, `property/error.schema.ts`, `provided.schema.ts`, `replay.schema.ts`, `IncompleteObservationError.schema.ts`, `TraceGraph.schema.ts`. **All 6 fail for a reason other than "the block legitimately uses a capability":** each hangs in the dynamic import of the harness its block requires, after its own code and registration complete. Before the per-module evidence, the same 19-module gap was stated as "cannot be evaluated by the engine"; the split above replaces that with named mechanisms, of which one class (3 modules) is the harness's own surface and one (13 modules) is a single engine fault reachable from one construct.

## Findings kept from the measurement

**F1 — Whole-graph define crashes both builds.** The configuration the runner never produces, defining `import.meta.vitest` as `true` for every module, bundles to 2,441,072 bytes and faults in both shipped builds at module load: `stack underflow (op=112, pc=768)` for the released-sync build and `stack underflow (op=111, pc=765)` for quickjs-ng. A single block-bearing module bundles to 1,304,410 bytes and loads; the harness entry alone loads. The fault tracks graph size and the number of top-level awaits, not the harness.

**F2 — ES2022 class fields do not parse.** Effect's published `Optic` module declares bare `get;` and `set;` class fields. Evaluated at ES2022 with fields kept, QuickJS rejects the module with `SyntaxError: invalid property name` at the field declaration. The package therefore bundles at ES2022 with esbuild's `supported: { 'class-field': false }`, which lowers fields and parses; the prototype's ES2020 target avoided the same rejection. This is a syntax target choice, not an engine capability.

**F3 — Runtime disposal aborts after promise-heavy programs.** After a program that ran hundreds of property iterations, disposing the QuickJS runtime aborts with `Assertion failed: list_empty(&rt->gc_obj_list)` in `JS_FreeRuntime`, and the wasm module is unusable afterwards. Disposing only the context does not abort; the runtime and its compiled modules stay with the process. The package's teardown does exactly that, and thirteen fixture runs share one process.

**F4 — A dynamic import is the sharp edge, not module size alone.** Static imports of the same harness load and run; the dynamic form leaves a promise pending with an empty job queue below the `stack underflow` size, and faults at load above it. Any design that keeps in-source blocks in the published graph lands on this path, because the blocks import the test surface dynamically to stay out of the published bundle.

## Decision

The sandbox ships as the published package `@systemfsoftware/decision-sandbox`. It implements the per-module rule, and its fixtures pin that rule.

The repository's own CI check is **not built**. G1.a, G1.b and G1.d pass locally, so the design is sound where the engine can load the graph; G1.e fails, and the per-module table above shows why: the six decision modules that a purity check must run all hang in the dynamic import their own blocks perform, and the runtime modules a check might also cover split into one engine fault, one harness surface gap and one deleted timer. The plan's no-go rule stops the check at that gate. The gaps are recorded rather than allowlisted.

No CI workflow changed, no check was added, and no allowlist exists. The first unit, deleting `Cell.orElse` and `Cell.match`, is independent and keeps its own pull request.

## What would overturn the check's verdict

- An engine or bundling arrangement under which a block's dynamic import of the test surface settles. The minimal probes here (`await import()` of a two-line module versus the harness) are the acceptance test; a working static import alone is not enough.
- A QuickJS build that evaluates the 2.4 MB and larger graphs without `stack underflow`. Re-run the same per-module sweep; a working load alone is not enough.
- Accepting the removal of in-source blocks, which the sandbox's purpose rejects: it would drop private-helper tests and would be a different design.
- SES with explicit throwing shims, which is the cost fallback only. The cost gate was measured locally but not on hosted runners, so that fallback is not triggered by this record.
