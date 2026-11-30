---
title: Decision Sandbox, Starting With Deleting Cell.orElse and Cell.match - Plan
type: refactor
date: 2026-11-30
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Decision Sandbox, Starting With Deleting Cell.orElse and Cell.match - Plan

## Goal Capsule

- **Objective:** A coding agent cannot merge decision code that uses ambient capabilities (clock, randomness, network, file system, process) on any path its tests run, and no cell combinator in the library turns a failed run into a made-up successful answer. Until the measurements say the check is worth building, only the second half holds. The plan says that plainly and does not claim more.
- **Means:** First, delete `Cell.orElse` and `Cell.match` (KTD1). Then measure whether a decision's tests can run in a QuickJS context that has no ambient capabilities (KTD2 to KTD6). Build the CI check only if gates G1 and G2 pass.
- **Authority:** The repository owner, then this plan, then `AGENTS.md` (root) and `repos/constitution/` (`CODING_STANDARDS.md`, `REVIEW.md`, `GRADERS.md`). Where they conflict, the repository rules win over this plan.
- **Execution profile:** Four pull requests. PR 1 and PR 2 start together; each later one starts only when the earlier gate has passed:
  - PR 1: U1 and this plan file (REPO-D2: the only plan file in any of these PRs). It can ship today.
  - PR 2: U2, ending in gate G1 (which now includes the sandbox-gap check that U3 used to own).
  - (U3 is cut. See Ruling Amendments.)
  - PR 3: U4. Starts only if G1 passed.
  - PR 4: U5 (commit 1) and U6 (commit 2, an Evaluator surface, so it gets its own commit).
- **Stop conditions:** Stop and record the reason in the decision record (U2/U3) when any of these happens:
  - a gate returns no-go and its stated fallback is used up;
  - a planted ambient-capability call passes inside the sandbox;
  - the work would need a private symbol exported, an in-source test block removed, or code classified by file name or suffix;
  - the work would need the sandbox at runtime in production.
    When work stops after U1, U1 stays shipped, and the PR that records the stop deletes the harness package (SF-SHP-7).
- **Who finishes:** Whoever runs `ce-work` on each unit; the owner decides any open question.

## Ruling Amendments

A design ruling reviewed this plan after it was written. Where the text below conflicts with an amendment, the amendment wins.

- A1. **Sequence.** U3 and gates G2.a and G2.c are cut; G2.b became G1.e. The `project-mutation` CLI, gate G1.m and the deferred unit for running mutants in the sandbox are cut.
- A2. **What the sandbox removes (KTD4 additions).** Also throw on `Date()` called without `new`. Delete `WeakRef`, `FinalizationRegistry` and `Error.captureStackTrace`. Never provide default-locale `Intl`: it reads the host's locale and time zone, so it stays absent and is not a sandbox gap.
- A3. **Heap state is not a capability.** The sandbox removes host capabilities, not mutable memory. The harness therefore deep-freezes each input, runs each subject twice per input, and requires structurally equal results. A later grader change, outside this plan, makes surviving and uncovered mutants in the whole first-party execution closure of each decision fail CI, and requires each kill to come from a test that ran in the sandbox.
- A4. **Cross-engine parity.** The harness records the decision's return value per generated input in the sandbox and in Node at the same seeds and compares the values, not only the pass or fail verdicts.
- A5. **SES fallback conditions.** Acceptable only inside a dedicated worker thread, with explicit throwing shims for the clock, randomness, `Intl`, `WeakRef`, `FinalizationRegistry` and throwing Node built-in stubs, and only if it passes every G1.b fixture including constructor reflection.
- A6. **Which tests run in the sandbox (replaces the KTD7 test rule).** A decision's sandbox tests are its in-source blocks plus external test files whose bundled graph reaches the decision without passing through a sandwich, a layer or a local-oracle fixture. Integration tests that open sockets or files are not sandbox tests. A decision with no sandbox test fails the check.
- A7. **Local gate budget (U6).** The check joins `check:local` only if a single changed package runs in at most 5 s; otherwise it runs in CI and before push.
- A8. **Existing purity lint rules.** Out of scope here. They are retired only after A3's grader change is green: the import rule completely, and only the ambient and import half of the body rule; its structural half stays.
- A9. **`Cell.collectAll`.** Left alone in U1. A later change removes its fold parameter.
- A10. **Recovery on a cell's run in a shell.** Out of scope; it belongs to a later type-aware shell call rule.
- A11. **The harness is a published package (replaces KTD9).** It lives at `packages/decision-sandbox` as `@systemfsoftware/decision-sandbox`, open source and usable outside this repository, with generated `exports`, a `bin`, a README for adopters and a changeset. Wherever this plan says `tooling/decision-sandbox`, read `packages/decision-sandbox`. Nothing in it may assume this repository's layout.

---

## Product Contract

### Summary

Two `Cell` combinators let a shell turn any failed run into a constant answer: `orElse` runs a fallback cell, and `match` folds the failure into a value. Deleting them is small and can ship today. Proving that decision code is effect-free is the larger goal. The approach here is execution, not reading code: bundle each decision's import graph together with its tests and run them in a fresh QuickJS context where ambient capabilities do not exist. Two measurements decide whether that check is affordable and accurate enough to build.

### Problem Frame

A coding agent can put an effectful call into a function and still have it read as pure, either directly or through a library it imports. No reader, human or automated, can tell reliably whether a function is pure. Lint rules that look for effects in the source are evidence that is easy to get around. What a test run in an environment without capabilities shows is limited but solid: every path the tests run did not need a clock, randomness, I/O or the process. Code that needed one throws.

Two limits are part of the design and are not defects:

- The sandbox proves nothing about paths no test runs.
- Code that detects which environment it is in can take a different branch inside the sandbox.

R9 and the Risks section cover both.

Separately, `Cell.orElse` (`packages/effect-cell-types/src/Cell.ts:283`) and `Cell.match` (`Cell.ts:366`) let a shell turn an infrastructure failure into a successful answer with no type-level trace. The only callers in this workspace are the library's own tests: `tests/cell-pipeline.integration.test.ts` (lines 49, 62, 163) and `test-types/cells-surface.tst.ts` (lines 538, 543, 547, 604, 616). That was checked by grep. Consumers outside this workspace were not checked (unverified).

### Requirements

- R1. `Cell.orElse` and `Cell.match` no longer exist in `@systemfsoftware/effect-cell-types`. Their definitions, the API report, the README mentions and the tests that cover them are deleted in the same PR (SF-SHP-7). A changeset ships with the breaking change (REPO-R1, REPO-R2).
- R2. One recorded measurement compares sandbox time with Node time for the property tests of at least one real production workflow, at the same seeds and run counts (SF-TST-7 forbids lowering run counts to make it fit).
- R3. One recorded projection says whether the mutation run could execute in the sandbox in CI. It is built from CI's own mutation data, never from a local mutation run (REPO-D3).
- R4. (Cut, see A1.) The 91 modules the prototype rejected (72 at bundle, 19 at load) are classified by executing them, not by reading them or by file name. The result is a false-positive rate.
- R5. Gates G1 and G2 are explicit go/no-go thresholds. Every no-go names what happens next.
- R6. If both gates pass, a CI check finds each workflow decision by what the code does (SF-GATE-4), bundles the decision's import graph with every test that reaches it, and runs those tests in QuickJS with ambient capabilities absent. It fails when any run throws for a missing capability or a test fails.
- R7. Nothing in this plan forces a private symbol to be exported, removes or bypasses an in-source `import.meta.vitest` test block, forbids pure helpers from living in modules that also do I/O, or classifies code by file name or suffix.
- R8. The sandbox runs at CI/test time only, never in production.
- R9. The check's evidence stays honest. Its output and the decision record say that it covers only executed paths, and they name the evasion routes that remain.
- R10. Every new check has a red-then-green proof (SF-GATE-5), fails on an empty input set (SF-GATE-3), and is enabled at error severity only over a clean tree with no allowlist (SF-GATE-6).

### Scope Boundaries

- In scope: U1 to U6 below.
- Not in scope: the larger design of many module kinds; hosting decisions in QuickJS at runtime; running mutation locally; making mutation survivors fail CI; retiring the existing static purity lint rules (Open Questions).
- Cut: running Stryker mutants inside the sandbox. A later grader change joins the Node mutation report to the sandbox-executed test IDs instead (Ruling Amendments, A3).

### Success Criteria

- Unit 1 can be done today by a reader who has not seen the conversation that produced this plan.
- Each later unit names the recorded number that decides whether it starts.

### Sources

- `packages/effect-cell-types/src/Cell.ts`, `README.md` (lines 240, 257), `etc/effect-cell-types.api.md` (line 14)
- `packages/effect-cell-types/tests/cell-pipeline.integration.test.ts`, `test-types/cells-surface.tst.ts`
- `packages/trace/trace-spec/src/*.workflow.ts`, `packages/sim/differential-spec/src/core/*.workflow.ts`, and their `__tests__/*.workflow.property.test.ts`
- `packages/runner/vitest/src/mod.ts`, `src/internal/property/engine.ts`
- `packages/oxlint-plugin/make-boundary/src/MakeBoundary.ts`, `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/src/rules/{decision-code-imports,make-body-purity}.ts`
- `packages/trace/trace-spec/stryker.config.ts`, `.github/workflows/reusable-mutation.yml`, `.github/AGENTS.md`
- `tooling/package-layers/` (the pattern for a private tooling package)
- A throwaway prototype outside the repository, not committed (quickjs-emscripten 0.31.0, esbuild 0.28.2). Its numbers are quoted under Assumptions. They were not re-measured while writing this plan and cannot be reproduced from the repository until U2 lands.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Delete `orElse` and `match` outright, with no deprecation step.**
  - Rejected: a deprecated alias for one release, because SF-SHP-5 forbids shims and there are no callers in the workspace.
  - Rejected: a version that accepts only a decision cell as the fallback, because it still turns a failure into a value.
  - Limit, stated plainly: a shell can still call `Effect.orElseSucceed` or `Effect.match` on `cell.run(input)`. U1 removes the library's own way to do it; it is not enforcement. No test or type assertion checks that the names are absent: that would be a check keyed on a name (SF-GATE-2) guarding something the compiler already refuses.
  - Bump: `major` (the package is at 12.2.4; removing an export breaks callers). Review decides the bump (REPO-R2). Commit: `refactor(effect-cell-types)!: delete Cell.orElse and Cell.match`.

- KTD2. **Purity is decided by execution in an environment without capabilities, not by reading code.**
  - Rejected: the existing static rules (`make-body-purity`, `decision-code-imports`). The owner rejected the premise that reading code can establish purity, and an effectful library behind an import defeats them.
  - Rejected: banning globals in the type layer, i.e. compiling decision graphs without `@types/node`. `Date` and `Math` are in every ES lib, and `any` gets around it. Not enough alone, though it could complement the check later.

- KTD3. **The engine is QuickJS (quickjs-emscripten), used in CI and tests only.** It is a separate engine with no host objects, so absent capabilities are absent by construction: in the prototype, `fetch`, `process` and `require` stayed unreachable even through `Function`-constructor reflection. The cost is interpreter speed, which G1 measures. The REPO-W8 record (U2) evaluates these alternatives with the same protocol where possible:
  - an SES `Compartment` in Node: native speed, same engine as production; whether it blocks `Date.now` and `Math.random` by default is unverified. This is the fallback if G1's cost threshold fails.
  - `node:vm` with a fresh context: fast, but not a security boundary, and host objects can leak.
  - Deno with all permissions denied: blocks I/O but not the clock or randomness.
  - a separate V8 isolate (isolated-vm or workerd): heavy native dependency.

- KTD4. **What is absent, and how.**
  - Node built-in modules (`node:*`, `module`) resolve to stub modules whose exports throw on use, naming the module and export. They are not rejected at bundle time. A pure helper in a module that also imports `node:fs` stays importable, which satisfies R7. A call into the module fails, which is the execution premise.
  - Capability globals are deleted: `fetch`, `process`, `require`, `setTimeout`/`setInterval`, `performance`, `crypto`.
  - `Date.now()`, a zero-argument `new Date()` and `Math.random()` throw with named messages. `new Date(value)` keeps working, because building a date from a given value is pure.
  - A `TextEncoder`/`TextDecoder` shim is installed (QuickJS lacks them).
  - Rejected: rejecting at bundle time (the prototype's policy). U3 measures its false positives.
  - Rejected: deleting `Date` entirely, which breaks pure date construction and schema date codecs.

- KTD5. **In-source test blocks run inside the sandbox.**
  - `import.meta.vitest` is defined as a truthy value, and `vitest` and `@systemfsoftware/vitest` are aliased to the sandbox harness. The blocks' `await import(...)` calls then resolve inside the bundle, and private helpers are tested where they live.
  - Rejected: defining it as `undefined` (the prototype). That drops the tests of private helpers.
  - Rejected: requiring exports. The owner rejected it, and it breaks R7.

- KTD6. **Reuse the real property engine rather than write a second one.**
  - The harness bundles `@systemfsoftware/vitest`'s property engine over a minimal stand-in for `vitest`: test registration plus the `expect` subset the tests use. Seeds and run counts come from the host and match the Node run.
  - Rejected: a separate `it.prop` stand-in. It would be a second implementation that drifts (SF-SHP-8).
  - Feasibility is unverified. `internal/property/engine.ts` imports the `FileSystem`/`Path` types and a seed store, and `mod.ts` imports `vitest` itself. U2 records which of these works:
    - the engine bundles as it is;
    - the engine's pure part has to be split out, which changes a published package and needs a changeset;
    - neither works, which is a G1 no-go.

- KTD7. **Decisions are found by what the code does.**
  - A decision is a module that calls a constructor member of `Workflow` imported from `@systemfsoftware/effect-cell-types`, resolved the way `packages/oxlint-plugin/make-boundary/src/MakeBoundary.ts` resolves it (`WORKFLOW_SOURCE`, `WORKFLOW_CONSTRUCTOR_MEMBERS`). Never by the `.workflow.ts` suffix (SF-GATE-4).
  - "A decision's tests" means every external test file or in-source block whose bundled graph (esbuild metafile) contains that module.
  - Reuse `make-boundary` or extract its resolution logic (SF-SHP-8). U5 decides which, because `collectMakeBoundaries` takes an oxlint `Context`.

- KTD8. **Mutation stays on Node.** Mutation is advisory today: survivors are reported and never fail CI. The sandbox's evidence therefore covers executed paths only until the follow-up grader change (Ruling Amendments, A3) makes survivors in decision code fail CI and requires each kill to come from a sandbox-executed test (R9).

- KTD9. **The tooling lives in a private workspace package `tooling/decision-sandbox`,** following the `tooling/package-layers` pattern.
  - It is written in TypeScript (SF-SHP-9).
  - `esbuild` comes from the existing catalog entry (`^0.28.2`).
  - `quickjs-emscripten` is added to the catalog at an exact version, together with the REPO-W8 record.
  - It is private, so it needs no changeset (unverified until `changeset-check` runs on PR 2).

### Assumptions

These are reported by the prototype run and were not re-verified while writing this plan:

- Bundling the real workflow `packages/trace/trace-spec/src/judge-tempo-answer.workflow.ts` with Effect gave about 830 KB, bundled in about 70 ms and loaded in about 100 ms. It decided correctly, and 1,000 decisions took 53 ms in a loaded context.
- 376 non-test `src` modules took 26.3 s cold and one at a time: 285 loaded, 72 were rejected at bundle (`node:crypto` 25, `module` 24, `node:fs` 10, others) and 19 threw at load (`process` 8, top-level `Date` 3, others).
- One engine failure on valid code: `packages/trace/trace-spec/src/FailureDump.ts`, "stack underflow".
- The QuickJS wasm is 518,880 bytes (241,334 gzipped).
- Required settings: esbuild target `es2020`; resolve condition `@systemfsoftware/source`; the `TextEncoder`/`TextDecoder` shim.
- Loading alone does not tell a decision from a shell: `tempo-trace-store.ts` loads fine.
- The prototype did not check whether its load and reject verdicts were correct.

Checked by grep while writing this plan:

- This workspace has 8 production `Workflow.make` modules: 6 in `packages/trace/trace-spec/src/`, 2 in `packages/sim/differential-spec/src/core/`.
- 7 of them have a `__tests__/*.workflow.property.test.ts`. `judge-tempo-answer.workflow.ts` is imported only by `tempo-trace-store.ts`, so it has no test that reaches it without going through a shell.
- 48 `src` files carry an in-source block. They import either `@systemfsoftware/vitest` or `vitest` dynamically.
- `trace-spec`'s Stryker config sets `break: 100` and ignores mutants inside in-source vitest blocks.

### Gates

| Gate                | Recorded where                 | Go when all hold                                                                                                                                                                                                                                                         | No-go action                                                                                                                                                                                                                                                                                           |
| ------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1.a Parity         | U2 record                      | Every test in `packages/trace/trace-spec/src/__tests__/settle-remote-read.workflow.property.test.ts` (the largest, 7 properties) passes in the sandbox with the same test count, seeds and run counts as its Node run.                                                   | One round of harness fixes; if it still fails, stop (whole plan).                                                                                                                                                                                                                                      |
| G1.b Discrimination | U2 record + committed fixtures | In a scratch tree, a planted `Date.now()`, a planted `Math.random()` and a planted call into a `node:fs` export inside the decision each make the sandbox run fail and name the capability, while the Node run of the same tests passes. The unmodified decision passes. | Stop (the premise fails).                                                                                                                                                                                                                                                                              |
| G1.c Cost           | U2 record                      | On a GitHub-hosted `ubuntu-latest` runner: total wall-clock for all tested production decisions ≤ 60 s, and no single test file over 30 s (bundle + load + run). The ratio of sandbox to Node run time is recorded but does not gate.                                    | First fallback, still QuickJS: generate the inputs in Node with the real property engine and execute only the bundled decision and its assertions over that batch in one loaded context. If that also fails, measure the SES alternative under the conditions in Ruling Amendments A5. Otherwise stop. |
| G1.d Engine         | U2 record                      | No engine crash on valid code within the graphs of the 8 production decisions.                                                                                                                                                                                           | Try the other QuickJS build that quickjs-emscripten ships (a quickjs-ng variant; whether it exists is unverified) once. If it still crashes, stop: an allowlist is forbidden (SF-GATE-6).                                                                                                              |
| G1.e Sandbox gaps   | U2 record                      | Zero failures caused by a sandbox gap (a missing built-in that is not a capability, the `es2020` down-level, or the engine) across the graphs of the 8 production decisions and of the modules that carry an in-source test block and import no capability.              | One round of sandbox fixes; if a gap remains, stop. No allowlist is permitted.                                                                                                                                                                                                                         |

"Stop" means: record the numbers and the reason in the decision record, delete `tooling/decision-sandbox` and its catalog entry in the same PR (SF-SHP-7), and keep U1.

### Sequencing

U1 and U2 are independent and start together. U4 to U6 start only if G1.a to G1.e pass. U3 is cut.

---

## Implementation Units

### U1. Delete Cell.orElse and Cell.match

**PR 1. Waits on:** nothing.

- **Goal:** R1.
- **Files:**
  - `packages/effect-cell-types/src/Cell.ts`: delete `orElse` (from line 277, its doc comment included) and `match` (from line 361, its doc comment included). Leave `mapError`, `tap` and the rest unchanged.
  - `packages/effect-cell-types/etc/effect-cell-types.api.md`: regenerate with `pnpm --filter @systemfsoftware/effect-cell-types api:update`; never hand-edit it.
  - `packages/effect-cell-types/README.md`: change the line 240 table row to `mapError`, `tap`, described as "remap failures of `read` or a handler, or observe answers". Rewrite the line 257 sentence so it names only `mapError`.
  - `packages/effect-cell-types/tests/cell-pipeline.integration.test.ts`: delete the scenarios "An order the primary gateway cannot reach is answered by the fallback gateway" (about lines 44–55), "An order the primary gateway handles never reaches the fallback gateway" (about 57–68) and "A broken order and a good order collapse into one plain status report each" (about 157–180). Keep `fallbackCell` (still used at about line 218) and `GatewayOutage` (still used by `mapError` and `collectAll`).
  - `packages/effect-cell-types/test-types/cells-surface.tst.ts`: delete `Should_NarrowToTheFallbackError_When_Recovering`, `Should_ReadTheSameCell_When_RecoveringDataFirst`, `Should_RefuseAFallback_When_ItsInputIsNotTheCommand`, `Should_FoldTheOutcome_When_Matching` and `Should_ComposeFurther_When_MatchedCellZips`. Rename the describe block "the sequencing arrows and the match destructor" to "the sequencing arrows". Delete any fixture left with no use.
  - `.changeset/<new>.md`, through `pnpm change --bump major --summary "…" @systemfsoftware/effect-cell-types`. The body states only what consumers see: both functions are gone. Turning a failure into a value is a decision: capture the fallible read with `Effect.result` in `read` and decide on the result inside `Workflow.make`. The body must not recommend recovering with `Effect` combinators at the call site.
  - `docs/plans/2026-11-30-HHMM-refactor-decision-sandbox-plan.md` (this plan).
- **Approach:** Under SF-TST-5 these deletions are tests of removed behaviour. They are deleted, not rewritten. Leave `docs/plans/2026-09-26-1539-feat-cell-refusals-answer-on-response-plan.md` alone: it is a historical plan.
- **Test scenarios:** None added. The behaviour is gone, and the compiler refuses any remaining call.
- **Verification:**
  - `pnpm check:local` exits 0. It covers `build` (which runs `api:check`), `typecheck`, `test`, `test:types` and lint.
  - `git grep -nE 'Cell\.(orElse|match)\b' -- . ':!repos' ':!docs/plans'` returns nothing.
  - `gh pr checks --watch --fail-fast` exits 0, Changeset Check included.

### U2. Sandbox harness and test-execution measurement

**PR 2. Waits on:** nothing (it may land before or after PR 1).

- **Goal:** R2, R3, R7, R8. Produces gate G1.
- **Files:**
  - `tooling/decision-sandbox/package.json`: private package named `@systemfsoftware/tooling-decision-sandbox`, with the same scripts as `tooling/package-layers`.
  - `tooling/decision-sandbox/src/`:
    - bundle step: esbuild with target `es2020`, condition `@systemfsoftware/source`, the KTD4 throwing stubs for Node built-ins, and the KTD5 define and aliases;
    - sandbox step: a fresh quickjs-emscripten context per test file and the KTD4 prelude;
    - harness: the KTD6 `vitest` stand-in;
    - a CLI `measure <test-file>` that prints bundle, load and run times plus test counts;
  - `tooling/decision-sandbox/tests/` with `__fixtures__/`: small synthetic decisions and their tests (below). They are not copies of real workflows.
  - `pnpm-workspace.yaml`: add an exact-version catalog entry for `quickjs-emscripten`.
  - `docs/solutions/tooling-decisions/decision-sandbox.md`: the REPO-W8 record (the KTD3 alternatives, why QuickJS is measured first, the KTD4 policy) and the measurements: G1.a to G1.d and G1.m with commit SHA, runner type, seeds and run counts, the Node baseline command and the verdict.
- **Approach:**
  - Measure on CI hardware. A temporary measurement step must not change a workflow in this PR. Run the CLI by hand on a GitHub-hosted runner through a scratch workflow in a fork or a throwaway branch. The local host's numbers are recorded only as a second data point.
  - Node baseline: `pnpm --filter @systemfsoftware/trace-spec exec vitest run src/__tests__/settle-remote-read.workflow.property.test.ts`, timing the run phase separately from start-up. That is a single file, not a full suite.
  - G1.b plants go in an uncommitted scratch edit. Record the exact diff and the output.
  - Record which KTD6 outcome happened.
  - Also run the other 6 production property files. Their pass or fail is recorded but does not gate.
- **Test scenarios** (each runs through the CLI; each names the failure it catches):
  - A fixture decision that calls `Date.now()` fails and names `Date.now`. Catches: the ambient clock leaking into the sandbox.
  - A fixture decision that calls `Math.random()` fails and names it. Catches: ambient randomness leaking in.
  - A fixture decision that imports a pure helper from a module that also imports `node:fs`, and never calls `fs`, passes. Catches: a slide back to rejecting at bundle time, which would force pure helpers out of shell modules (R7).
  - A fixture decision that calls an export of `node:fs` fails and names `node:fs`. Catches: a stub that silently returns a value.
  - A fixture that reaches `process` through `Function`-constructor reflection fails. Catches: host objects leaking into the context.
  - A fixture module with an in-source block testing a private, unexported helper reports that block's tests as run. Catches: in-source blocks being stripped (R7, KTD5).
  - Two fixture test files that share a module-level counter each see it start fresh. Catches: one context reused across files.
  - `new Date(0).toISOString()` in a fixture decision passes. Catches: the KTD4 policy flagging pure date construction.
- **Verification:**
  - `pnpm --filter @systemfsoftware/tooling-decision-sandbox test` passes.
  - `pnpm check:local` exits 0.
  - `pnpm gate:layers` accepts the new package.
  - The decision record contains the G1 table filled with numbers and a go or no-go verdict.

### U3. (Cut) Classify the rejected modules by execution

> Cut by design ruling: the rejected set is mostly adapters, plugins and CLIs that legitimately use Node built-ins, so its thresholds would stop the plan for the wrong reason. Its one valid gate is G1.e. The text below is kept only as history; do not implement it.

**PR 3. Waits on:** PR 2 merged, and G1.a to G1.d recorded as go.

- **Goal:** R4. Produces gate G2.
- **Files:**
  - `tooling/decision-sandbox/src/`: a `classify <module-list>` CLI. For each module it records the prototype-policy verdict, the load verdict under the KTD4 policy, and the result of running in the sandbox every test whose graph contains the module (external files and in-source blocks).
  - `docs/solutions/tooling-decisions/decision-sandbox.md`: add the classification table and the G2 verdict.
- **Approach:** Rebuild the module list from source: every non-test `src` module the prototype policy rejects. Never copy the list, and never select modules by name or suffix. If the count is not 91, record the new count and use it. Each module lands in one class:
  - L1. Rejected by the prototype policy; under KTD4 it loads and its tests pass. Tainted only by an import.
  - L2. Loads under KTD4; its tests fail on a missing capability. Effectful when called.
  - L3. Loads under KTD4; no test the harness can run reaches it. Tainted, verdict unknown.
  - L4. Fails at load under KTD4 on a capability. Effectful at import.
  - L5. Fails because of a sandbox gap: a missing pure built-in (for example `Intl`), the `es2020` down-level, or the engine.

  Two rates are reported:
  - prototype-policy false-positive rate = (L1 + L5) / 91, with L3 reported as the lower and upper bound;
  - U4-policy false-positive rate = L5 / (L2 + L4 + L5).

  Check each L2 and L4 verdict mechanically: the thrown error names a capability, and the throwing frame is in that module's own graph. A test the harness cannot run counts toward L3; it is never guessed.
- **Test scenarios:** One fixture per class (L1 to L5), each placed in its class. Catches: a classifier that confuses a tainted import with real use.
- **Verification:** The fixture tests pass; `pnpm check:local` exits 0; the record holds the class counts, both rates, the L5 list for the production decision graphs, and the G2 verdict.

### U4. Clear the tree for the check

**PR 3. Waits on:** PR 2 merged, and G1 recorded as go.

- **Goal:** R10 (SF-GATE-6: no allowlist, so every existing failure is fixed first).
- **Files:**
  - Decide at this point: run the U5 discovery and sandbox over the workspace's current decisions and fix every failure where it starts.
  - Known now: `packages/trace/trace-spec/src/judge-tempo-answer.workflow.ts` has no test that reaches it without a shell. It needs a property test in `packages/trace/trace-spec/src/__tests__/` (or the decision is restructured). The failure that test catches: a tempo answer judged wrong for a span set (SF-IMP-5; this is runtime behaviour no type proves). Use `architect-property-tests`.
- **Approach:** No fix may export a private symbol, remove an in-source block, or move a pure helper out of a shell module only to satisfy the check (R7). If a failure can only be fixed that way, stop and ask the owner.
- **Test scenarios:** As each fix requires, each naming its failure mode.
- **Verification:** The U5 CLI, run from the PR branch, reports zero failures over every discovered decision; `pnpm check:local` exits 0.

### U5. The decision-sandbox check

**PR 4, commit 1. Waits on:** PR 3 merged.

- **Goal:** R6, R9, R10.
- **Files:**
  - `tooling/decision-sandbox/src/`: a `check` CLI that discovers decisions (KTD7), finds each decision's tests, bundles and runs each test file in a fresh context, and exits non-zero on any failure. Its output names the decision, the test, the capability and the frame.
  - It fails when no decision is discovered, when a discovered decision has no test, or when a run executes zero tests (SF-GATE-3).
  - Its summary line says the evidence covers executed paths only (R9).
  - Root `package.json`: a script `gate:decisions` that runs it, for local reproduction.
- **Test scenarios:**
  - A fixture workspace whose decision calls `Date.now()` on a tested path makes `check` exit non-zero. Catches: a check that cannot fail (the red half of the red-then-green proof).
  - The same workspace with the call removed exits 0 (the green half).
  - A fixture workspace with no decisions exits non-zero. Catches: an empty corpus passing.
  - A fixture decision with no test exits non-zero. Catches: an untested decision being certified.
  - A fixture decision in a file named without `.workflow.ts` is still discovered. Catches: discovery keyed on file name.
- **Verification:**
  - The fixture tests pass.
  - `pnpm gate:decisions` exits 0 on the clean tree.
  - The PR body shows the red-then-green proof against the real tree: one planted `Date.now()` in a real decision fails, and removing it passes (SF-GATE-5).
  - `pnpm check:local` exits 0.

### U6. Run the check in CI

**PR 4, commit 2 (an Evaluator surface, in its own commit).**

- **Goal:** R6, R8.
- **Files:** `.github/actions/checks-lane` (this repository's lane hook, per `.github/AGENTS.md`). Add a lane that runs `pnpm gate:decisions`. Add it to `check:local` only if G1.c measured ≤ 60 s.
- **Approach:** Follow `.github/AGENTS.md` for failure reason codes. The reusable workflows' inputs stay backward compatible.
- **Test scenarios:** None in code. The CI proof is the gate.
- **Verification:** `gh pr checks --watch --fail-fast` exits 0 with the new lane present. A CI run on a throwaway commit with the U5 planted defect shows the lane red.

---

## Verification Contract

- Every unit: `pnpm check:local` exits 0 after the last edit, and `gh pr checks --watch --fail-fast` exits 0 (REPO-D1).
- U1 also: `api:check` (inside `build`), `git grep` returns nothing, Changeset Check passes.
- U2 and U3: the numbers live in `docs/solutions/tooling-decisions/decision-sandbox.md` with commit SHA, runner and command. Each gate row ends in a go or no-go.
- U5 and U6: red-then-green, first with fixtures, then once on the real tree and once in CI.
- Never: a local Stryker run (REPO-D3), a full test suite on a shared host beyond `check:local`, the sandbox at runtime in production.

## Definition of Done

- **Whole plan:** U1 merged. Each of G1 and G2 recorded with numbers and a verdict, or the plan stopped at a recorded gate. When both gates pass, U4 to U6 merged and the CI lane is green on main. No leftover experiment code; a stop deletes the harness package.
- **U1:** the verification above passes, and the changeset exists.
- **U2 and U3:** the decision record is complete, and fixture tests cover each named failure mode.
- **U4 to U6:** zero failures on the tree, red-then-green shown, and the lane enabled at error severity with no allowlist.
- Commits use `type(scope): subject` (REPO-C1). The plan, PR bodies and the record contain no private names, local paths, people, or agent or model names (SF-SEC-1).

## Risks

| Risk                                                                                                                               | Mitigation or residual                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Code that detects where it runs (`typeof process`, `import.meta.vitest` branches) takes a different branch in the sandbox.         | Residual. It shows only as advisory mutation survivors or `noCoverage` (KTD8). It is stated in the check's output (R9).                                                        |
| Paths no test runs are never checked.                                                                                              | Residual. Mutation reports them, without failing CI. Making survivors fail is a separate grader decision (Open Questions).                                                     |
| The `es2020` down-level means the sandbox runs different code from Node.                                                           | U3 L5 counts the failures it causes. Semantic drift that leaves tests passing is a residual risk (unverified size).                                                            |
| The property engine or Effect's runtime needs the ambient clock for its own bookkeeping, which would flag every Effect-based test. | Measured in U2 (KTD6). The harness never gives the sandbox a clock, because that would also give one to decisions. If the engine cannot run without one, that is a G1.a no-go. |
| fast-check's time-limit options and default seeding may read `Date.now` (unverified).                                              | The host supplies seeds. Time limits are recorded in U2. Run counts are never lowered (SF-TST-7).                                                                              |
| Engine bugs ("stack underflow" on valid code).                                                                                     | G1.d, with one alternative-build attempt.                                                                                                                                      |
| External consumers of `Cell.orElse` or `Cell.match` (unverified).                                                                  | `major` bump with a changelog entry.                                                                                                                                           |
| QuickJS interpretation is slower than Node's JIT.                                                                                  | G1.c gates on absolute time; SES is the fallback (KTD3).                                                                                                                       |

## Open Questions

- **Deferred, owner:** once U6 is green, retire `make-body-purity` and `decision-code-imports`? The second keys on `DECISION_FILE_SUFFIXES`, which is in tension with SF-GATE-4. Retiring them is a grader change in its own PR.
- **Deferred, owner:** should mutation survivors in decision code fail CI? Today they are report-only.
- **Deferred, owner:** `Cell.collectAll` keeps every outcome as a `Result`, so a shell can still fold a failure into a value. Is it in scope for a later deletion? Its exact semantics were not checked beyond `tests/cell-pipeline.integration.test.ts` around line 318.
- **Deferred, executor at U2:** which KTD6 outcome holds, and whether quickjs-emscripten ships a quickjs-ng build.
- **Blocking only if G1.c fails:** does the owner accept an SES compartment in Node in place of QuickJS? The owner asked for QuickJS by name.
