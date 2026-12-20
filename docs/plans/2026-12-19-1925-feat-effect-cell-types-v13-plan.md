---
title: Effect Cell Types v13 - Plan
type: feat
date: 2026-12-19
topic: effect-cell-types-v13
deepened: 2026-12-20
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Effect Cell Types v13 - Plan

## Goal Capsule

- **Objective:** Engineers can replay agent-authored workflow decisions deterministically and run multi-step Effect processes without hidden I/O, unhandled outcomes, missing services, or ambiguous crash recovery.
- **Means:** Upgrade `@systemfsoftware/effect-cell-types` to v13 with one tsrs-based symbol compiler, piped typestate commands, emitted pure ESM, and an owned fork of the upstream XState/Effect integration (KTD1–KTD9).
- **Authority hierarchy:** Product requirements govern behavior; KTDs govern mechanisms within those requirements; implementation units cannot override either. Repository standing law and existing consumer contracts remain binding.
- **Stop conditions:** Stop the stack if neither compiler frontend passes the existing Effect-heavy workflow corpus, if the type contracts require casts or hide services, if upstream XState cannot satisfy the recovery acceptance cases, or if the proof requires simplified replacement workflows.
- **Execution profile:** Nine stacked PRs, one per unit. U1 merges first; later units branch from the unit below, and every implementation branch is cut fresh from current `origin/main` (`1a735e9c33` at this plan revision). Evaluator changes remain isolated from the runtime they judge. The owning chat drives implementation, review, and merge; no unit waits for a separate conductor.

---

## Product Contract

### Summary

Upgrade the existing package to v13 while current consumers temporarily remain on npm 12.2.7. A single compiler resolves architectural symbols, validates transitive purity, emits deterministic ESM and manifests, and exposes the same result through a thin Vite adapter. Piped commands and durable processes retain Effect requirements through the composition root. Permanent suites protect every delivered behavior.

### Problem Frame

Current workflow types cannot prove that a decision is pure after it calls a plain local helper. Filename-keyed lint misses transitive clocks, randomness, and I/O, so identical inputs can produce different replay outcomes. Multi-step processes add a separate risk: an external call may complete without its result being committed, making a blind restart ambiguous.

The redesign must make these failures visible before execution while preserving the existing schema, decision-family, and Effect service contracts. Tests must remain in the repository after the proof succeeds; a disposable demonstration would leave every later regression unobserved.

### Key Decisions

- **Decouple consumers before redesign.** (recorded decision — chosen over an immediate workspace-wide rewrite: the published package remains a stable migration baseline.) Governs R1, R2.
- **Compiler reachability replaces filename taxonomy.** (recorded decision — chosen over `.workflow` suffix enforcement: purity and mutation membership follow the actual workflow graph.) Governs R3, R4, R15.
- **Semantic markers never force source-file splits.** (recorded decision — chosen over marker-count splitting: one file may contain several architectural symbols because correctness follows symbols, not file layout.) Governs R4, R15.
- **Piped typestate shells replace imperative authoring.** (recorded decision — chosen over `Effect.gen` shells: authored composition remains straight-line `pipe`/`flow` while types enforce phase order.) Governs R8, R9.
- **Pure decisions and explicit processes remain distinct.** (recorded decision — chosen over placing orchestration or business predicates inside workflow decisions.) Governs R8, R11, R12, R13.
- **The redesign is a v13 major upgrade of the existing package.** (recorded decision — chosen over a parallel `effect-cell-types2` package: the breaking architecture belongs to `@systemfsoftware/effect-cell-types`.) Governs R1, R2, R8, R16, R17.
- **Permanent verification is required.** (recorded decision — chosen over disposable-only proof: compiler, runtime, recovery, and consumer behavior must remain guarded after acceptance.) Governs R9, R13, R18.
- **Fork the current upstream XState/Effect integration into `effect-process`.** (recorded decision — chosen over adding `@xstate/effect` as a dependency: the process bridge is owned while XState core remains unmodified.) This source fork is scoped to the named upstream release with license and provenance preserved. Governs R11–R14, R16.
- **No new persistence adapter.** (recorded decision — chosen over the proposed Postgres adapter package: applications supply persistence behind the process contract.) Governs R12, R13.
- **Production executes ordinary emitted ESM.** Boa is excluded from production and supplies neither a purity proof nor a security boundary. Governs R7.
- **One endgame receives one clean cutover.** No compatibility aliases, legacy suffix mode, parallel package, or second orchestration model survives. Governs R16, R17.

### Architecture

```mermaid
flowchart TB
  Consumers[Current consumers] -->|temporary npm 12.2.7| Baseline[Published cell-types]
  Source[TypeScript symbols in any file layout] --> Compiler[One cell compiler]
  Vite[Vite adapter] --> Compiler
  Compiler -->|root-to-leaf diagnostics| Author[Author]
  Compiler -->|deterministic pure ESM + manifest| Runtime[v13 piped runtime]
  Compiler -->|emitted pure targets| Mutation[Mutation verification]
  Runtime --> Process[Owned durable process contract]
  Process -->|owned fork| ActorRuntime[XState Effect actor runtime]
  Process -->|CAS snapshots| Store[Consumer-supplied store]
```

### Requirements

**Migration and discovery**

- R1. The first delivered change keeps `@systemfsoftware/effect-cell-types` intact and changes `packages/sim/differential-spec` and `packages/trace/trace-spec` from `workspace:^` to published npm range `^12.2.7` (the range `workspace:^` currently packs as), with the lockfile resolving registry version `12.2.7` for both and patch release intents for both publishable consumers.
- R2. Both consumers retain passing typechecks and behavior before v13 migration; no undeclared manifest consumer remains on `workspace:` after R1.
- R3. `cell-compiler` discovers architectural roots by project-wide call-site scanning over the configured project's tsconfig program and source roots, validating every resolved `Workflow.make` call site (and, once they exist, piped-cell and process constructor symbols), including unexported, relative-import-only, aliased, and barrel-reached call sites; discovery never requires a package entrypoint export.
- R4. For each discovered call site, resolution follows canonical symbols through aliases, namespace imports, barrels, default exports, schemas, and plain helpers; multiple architectural markers and unrelated helpers may share one source file without triggering a split.

**Pure compiler and emitted artifacts**

- R5. The compiler lowers the consumer-owned workflow-reachable value graph into a default-deny pure IR, rejecting unresolved reachable symbols, unapproved imports, I/O, ambient clock or randomness, mutation, dynamic code (`eval`, `Function`, dynamic `import()`), async execution, unchecked type assertions (ordinary `as const` const assertions are permitted), suppressions, and reflective or dynamic constructor escapes (`Reflect.construct`, `value.constructor.constructor`, `new` on an unresolved or non-local symbol). Ordinary `new` construction of a locally declared `Schema.TaggedClass` subclass and `.schema.ts` schema class declarations are accepted: the class declaration and `Schema` internals stay opaque primitives, and `PureIR` lowers a locally declared class application to a pure construction node while rejecting `.constructor` property access and computed member escapes. Approved package exports are opaque primitives whose internal implementation graphs are not lowered; forbidden operations are rejected at the consumer-owned call site that reaches them.
- R6. A rejection identifies the workflow root, offending source span, complete dependency chain, violated rule, and Effect-shell replacement in human-readable and machine-readable output.
- R7. Successful compilation emits deterministic standard ESM plus a manifest containing stable workflow identity, architectural markers, schema references, source and emitted paths, reachable pure symbols, and compiler-input hashes; production executes that ESM directly. Manifest fields land with the unit that can produce them: envelope, decision markers, source/emitted paths, and compiler-input hashes in U2; schema references and reachable pure symbols in U3; piped-shell and process marker roles in U4 and U5.

**Types and commands**

- R8. v13 preserves schema-derived decode/encode, branded workflows, decision families, tagged `Result` errors, exhaustive writes, `CommandRejected`, and five-phase order while closing invalid values and call sequences through TypeScript types.
- R9. Authored shells use straight-line `pipe`/`flow`; illegal states and missing Effect services fail typecheck with tstyche evidence, and runtime tests never substitute for a type-level refusal.
- R10. Transaction-scoped reads and writes require a store-minted capability that cannot be constructed from arbitrary external I/O, so one command never spans provider calls or durable waits.

**Durable processes**

- R11. `effect-process` owns a fork of the current upstream XState/Effect integration, preserves Effect service requirements and scoped cleanup, and routes only closed decision or lifecycle tags. (pack: effect-architecture, instance-state-lives-in-the-constructor.md)
- R12. Durable snapshots carry schema and machine versions plus a branded optimistic store version; the process store exposes compare-and-swap persistence, an in-memory implementation, shared contract laws, and a tagged stale-write outcome.
- R13. Recovery commits intent before external work, attaches a stable operation key, and routes an accepted-but-unrecorded or otherwise uncertain outcome to reconciliation rather than blind retry; unresolved reconciliation reaches a terminal unknown outcome visible to the application, and duplicate delivery commits no additional transition or outbound effect.
- R14. A Layer-built service owns each long-lived actor within its scope, and actor requirements remain visible to the composition root. (pack: effect-architecture, instance-state-lives-in-the-constructor.md)

**Mutation, migration, and permanent proof**

- R15. The manifest's emitted pure ESM set defines mutation membership, including reached plain helpers and excluding shells, processes, and unreachable presentation code even when all share one source file. (pack: cell-architecture, presentation-is-a-formatter-the-write-phase-calls.md)
- R16. The migration deletes the suffix-keyed workflow purity and orchestration authorities (`@systemfsoftware/oxlint-plugin-dmmf-workflow` and the `sandwich-shell-is-straight-line` rule) and archived-repository instructions, updates affected concepts and pack rules, and removes obsolete lint and mutation filename references. The test-discipline filename rules for `*.workflow.property.test.ts` test placement remain; `origin/main` has no flake or catalog workflow-filename references to remove.
- R17. Superseded DMMF purity and cell orchestration surfaces are deleted without aliases once replacement acceptance cases pass; no `.workflow.ts` name remains necessary for correctness or verification.
- R18. A permanent trace-review integration suite compiles the existing unexported `trace-spec` settling and relation-verdict workflows through the public compiler entry without toy replacements, executes the emitted ESM behind the piped shell, and drives a durable process through a real in-process HTTP peer and in-memory store. It covers duplicate and out-of-order spans, quiet-period settlement, empty and partial timeout, hard-over-soft precedence, malformed responses, throttling, disconnects, crashes, stale writes, and duplicate delivery; original-deadline timer restoration is proved at U5 under a controlled Clock.

### Key Flows

- F1. Consumers move to the published baseline.
  - **Trigger:** The redesign begins.
  - **Steps:** Change the two dependency declarations and lockfile; install from npm; run existing consumer checks.
  - **Outcome:** Both consumers use 12.2.7 from the registry while the local package remains unchanged.
  - **Covers:** R1, R2.
- F2. A single command runs as a piped sandwich.
  - **Trigger:** A command enters the cell runtime.
  - **Steps:** Read encoded input through the transactional capability; decode; execute the compiled pure workflow; encode; dispatch the exhaustive writer.
  - **Outcome:** The caller receives one typed response with all domain outcomes and malformed input answered.
  - **Covers:** R5, R7, R8, R9, R10.
- F3. A durable process crosses an external-call boundary.
  - **Trigger:** A persisted process needs provider I/O, a callback, or a timer.
  - **Steps:** Commit the current snapshot and intended work; run the Effect actor outside the transaction; classify the result; commit the next snapshot or reconciliation state.
  - **Outcome:** Crash, uncertain acceptance, and duplicate delivery resume without an open transaction or blind repeat.
  - **Covers:** R11, R12, R13, R14.
- F4. The compiler rejects a transitive impurity.
  - **Trigger:** Any resolved workflow reaches an unsupported construct.
  - **Steps:** Resolve the canonical graph; lower to pure IR; stop at the first unsupported node; emit the root-to-leaf diagnostic.
  - **Outcome:** The build fails before execution regardless of filename or import alias.
  - **Covers:** R3, R4, R5, R6.
- F5. A trace review runs through the complete stack.
  - **Trigger:** The permanent integration suite starts a review through the consumer entry.
  - **Steps:** Compile existing workflows; decode peer responses; absorb spans; settle or time out; combine verdicts; commit and restore snapshots across injected failures.
  - **Outcome:** Tagged results and port-level effects satisfy the acceptance matrix, including no duplicate committed effect.
  - **Covers:** R3–R14 and R18.

### Acceptance Examples

- AE1. **Registry resolution:** Given both consumers declare `^12.2.7`, installation resolves registry version 12.2.7 for both, neither resolves to the workspace (`pnpm-lock.yaml` entries leave `link:../../effect-cell-types`), their existing checks pass, and the Changeset Check gate accepts the two patch intents. **Covers R1, R2.**
- AE2. **Valid workflow:** Given a workflow and plain span-deduplication helper with suffix-free names, compilation emits ESM and the Effect host returns the expected domain decision. **Covers R3, R4, R5, R7.**
- AE3. **Transitive impurity:** Given `settleRemoteRead` reaches `Date.now()` through a helper and barrel, compilation fails with the complete root-to-leaf chain and no emitted workflow. **Covers R3–R6.**
- AE4. **Reflective and dynamic escapes:** Given `eval`, dynamic `import()`, `Function`, `Reflect.construct`, `.constructor` traversal, or an equivalent helper-reached reflective or dynamic escape, the pure IR rejects it before emission. Ordinary `new` of a locally declared `Schema.TaggedClass` and `{} as const` pass. **Covers R5.**
- AE5. **Type-closed states and services:** Given missing or extra writers, reordered phases, a foreign decision, invalid state payload, forged transactional capability, or omitted service, the corresponding tstyche assertion proves refusal. **Covers R8–R10.**
- AE6. **No imperative authored shell:** Given `Effect.gen` in authored shell composition or an external provider call inside the transactional capability, the applicable static or type check rejects it. **Covers R9, R10.**
- AE7. **Crash and duplicate recovery:** Given persisted intent with a stable operation key, when the actor stops after provider acceptance but before outcome commit, restoration enters reconciliation; duplicate delivery preserves the key and adds no transition or outbound effect. **Covers R11–R14.**
- AE8. **Manifest-owned mutation membership:** Given reached pure helpers and an unreachable formatter in the same source file, emitted pure ESM includes only the reached decision graph and mutation targets exclude the formatter, shell, and process. **Covers R15, R17.**
- AE9. **Permanent realistic integration:** Given existing trace workflows and a local peer returning valid, malformed, throttled, disconnected, and delayed outcomes, the permanent suite distinguishes settlement, empty and partial timeout, hard-over-soft precedence, rejection, retry or reconciliation, stale-write refusal, and duplicate absorption across restarts. **Covers R18.**
- AE10. **One-file multi-marker compilation:** Given two decisions, one piped shell, one process, and private helpers in one source file, compilation emits an entry per decision without a split diagnostic and without admitting shell or process code into pure output. Acceptance is staged to the unit that defines each marker: two decision markers in U2, the piped-shell marker in U4, the process marker in U5. **Covers R4, R7, R15.**
- AE11. **Vite dev/build parity:** Given the same fixture project, Vite development and production build return identical diagnostics and manifest hashes as direct compiler invocation. **Covers R3–R7.**
- AE12. **Timer restoration:** Given a snapshot captured during a quiet period, restoration under a controlled Clock fires settlement at the original deadline and never early. U5 owns this acceptance in `timer-restoration.integration.test.ts`; U7 owns process restart and recovery through the consumer entry without restating timer restoration. **Covers R11–R14, R18.**

### Scope Boundaries

- No parallel `effect-cell-types2` package, compatibility aliases, suffix shims, or second orchestration model.
- No forced source-file splits or marker-count diagnostics.
- No Postgres or other production persistence adapter, database migration, or database-driver suite; consumers supply persistence behind R12.
- No live Tempo, paid provider, credentials, or real external service in the permanent suites; local in-process peers and controlled clocks provide deterministic boundaries.
- No production Boa, custom language, replacement Effect runtime, generator-persistence protocol, or hostile-code sandbox.
- No XState core fork without a demonstrated missing capability.
- No read-only presentation command, decision, or writer.

### Dependencies and Assumptions

- npm reports `@systemfsoftware/effect-cell-types` 12.2.7 and upstream `@xstate/effect` 1.0.0-beta.6; the fork baseline is that release with `xstate` 6.0.0-beta.9, and the package itself is not a v13 dependency.
- tsrs documents snapshot symbols and deterministic emit, but Effect-generic parity and snapshot identity remain acceptance-gate evidence rather than assumptions of correctness.
- Existing `Workflow`, `Sandwich`, `Cell`, schema, and consumer tests are baselines to preserve, not evidence that transitive purity already holds.
- Only `differential-spec` and `trace-spec` declare the package in manifests; Oxlint packages and fixtures also reference its name and are included in cutover inventory.
- Evidence was re-derived from current `origin/main` (`1a735e9c33`); the worktree that holds this plan is older, and implementation branches are cut fresh from current `origin/main`.

---

## Planning Contract

### Product Contract preservation

Changed R4 and R15 to allow one-file colocation and emitted-ESM mutation membership; changed R18 and its scope boundary to require permanent suites; clarified AE2, AE7, and AE9 without narrowing their original proof obligations. Added AE10–AE12 for colocation, Vite parity, and timer restoration.

Plan revision: U1 preserves the published `^12.2.7` range and ships patch intents for both publishable consumers; all repository evidence is re-derived from current `origin/main` (the deleted `effect-schema-vite` reference and the stale no-`repos/` premise are removed); R5/AE4/U2/U3 separate reflective or dynamic constructor escapes from ordinary `new` of a locally declared `Schema.TaggedClass` and permit `as const`; R3/KTD2/U2/U3/U7 use project-wide tsconfig/source-root discovery instead of entrypoint-only discovery; manifest fields and marker acceptance are owned by the unit that can produce them; U7 owns compiler/build/test wiring and emitted-ESM execution plus `Blueprint`/`Handle` compatibility; U8 owns every surviving importer, registry, preset, layer-map, vitest-config, lockfile, changeset, and `.github/AGENTS.md` surface.

### Key Technical Decisions

- KTD1. **One compiler frontend ships.** Start with pinned tsrs 7.1.0; evaluate the installed TypeScript 7 programmatic API against the same acceptance corpus only if tsrs fails. Remove the losing spike before merge; no runtime frontend abstraction or dual implementation survives.
- KTD2. **Markers are manifest records, not decorators or filenames.** A canonical architectural root is a resolved `Workflow.make` (U2), piped-cell constructor (U4), or process-constructor (U5) call site found by the project-wide tsconfig/source-root scan; the compiler records its role, symbol, source span, and emitted artifact, with one manifest record shape shared by every role. File count and entrypoint export status have no semantic authority.
- KTD3. **Vite is a thin whole-project adapter.** `buildStart` and watch invalidation call the same compiler as the CLI; per-module `transform` never performs independent type analysis or owns a second rule engine.
- KTD4. **Emitted pure ESM is the production and mutation boundary.** The compiler preserves shared pure dependencies in deterministic emitted artifacts and maps them back to source spans; mixed source files never become whole-file mutation targets.
- KTD5. **The v13 command surface keeps types as the first gate.** Existing schema and decision brands feed a piped typestate chain, while store-minted capabilities prevent provider calls inside one command's transaction.
- KTD6. **The process contract owns its actor fork and snapshot store.** Start from upstream `@xstate/effect` 1.0.0-beta.6 at commit `3d47cfc2016098a8034de5ab6cd3f0152a8a50a1` and `xstate` 6.0.0-beta.9, preserve license and provenance, and own the integration without a runtime dependency on `@xstate/effect`. This source fork is scoped to the named upstream release and does not change general dependency policy. `ProcessStore` alone owns process-snapshot CAS versions; command transactions never write process snapshots, and process code never writes domain state.
- KTD7. **Intent commit precedes external work.** A restored issued-but-uncommitted operation enters reconciliation with its stable key; upstream at-least-once restart never implies blind provider retry. Reconciliation may query a provider that supports stable-key lookup; otherwise it stops at a terminal unknown outcome and lets the application resolve it.
- KTD8. **Verification is permanent and tiered.** tstyche proves type refusals, Vitest proves published runtime behavior and compiler diagnostics, local oracles cover real boundaries, and existing consumers run their own suites after migration. (pack: testing, tests-reach-only-the-published-surface.md)
- KTD9. **Evaluator cutover lands separately.** Mutation configuration (U6) and Oxlint deletion (U8) are evaluator-only changes that do not share a commit with the runtime they judge; replacement acceptance (U3's corpus, U4's type refusals, U7's consumer suite) is observed green before deletion, and the applicable replacement gate is observed red before and green after the evaluator change.

### Alternatives Considered

- **Compiler frontend:** tsrs is the approved default because its documented API exposes canonical symbols and deterministic emit. Native TypeScript is the only alternative, evaluated against the same corpus if tsrs fails; maintaining both is rejected.
- **Process integration:** Depending on `@xstate/effect` was rejected in favor of forking the current upstream integration. Writing a new actor runtime from scratch is rejected because upstream already documents the required scope, snapshot, and timer semantics.
- **Mutation membership:** Whole-file mutation is rejected because mixed source files are legal. Source-span filtering is rejected as unnecessary custom machinery; emitted pure ESM gives production and mutation the same artifact boundary.

### High-Level Technical Design

Directional design only; exact implementation signatures remain implementation work.

**Public contract and ownership**

```mermaid
flowchart LR
  App[Consumer application] -->|compileProject| Compiler[cell-compiler]
  App -->|Vite config| Adapter[cell-compiler/vite]
  Adapter --> Compiler
  App -->|pipe command| Cells[effect-cell-types v13]
  App -->|start and restore| Process[effect-process]
  Cells -->|executes| ESM[emitted pure ESM]
  Process -->|owns actor scope| ActorRuntime[Owned XState Effect fork]
  Process -->|CAS| Store[application store]
```

**Compiler and mutation data flow**

```mermaid
flowchart TB
  Project[Project tsconfig source roots] --> Symbols[Canonical symbols and types]
  Symbols --> Roots[Decision, shell, and process markers]
  Roots --> Graph[Workflow-reachable graph]
  Graph --> IR{Closed pure IR accepts all nodes}
  IR -->|no| Diagnostic[Root, chain, span, rule, shell replacement]
  IR -->|yes| Emit[Deterministic ESM and manifest]
  Emit --> Execute[Effect host]
  Emit --> Mutate[Mutation target set]
```

**Atomic command**

```mermaid
sequenceDiagram
  participant Caller
  participant Shell as Piped Effect shell
  participant Store as Transaction capability
  participant Workflow as Emitted pure workflow
  participant Writer as Exhaustive writer
  Caller->>Shell: encoded command
  Shell->>Store: read within one unit of work
  Shell->>Shell: decode or CommandRejected
  Shell->>Workflow: decoded command
  Workflow-->>Shell: tagged Result
  Shell->>Writer: encoded outcome
  Writer-->>Caller: typed response
```

**Durable recovery state machine**

```mermaid
stateDiagram-v2
  [*] --> Committed: persist snapshot
  Committed --> Issued: CAS commit of intent and stable key
  Issued --> Classify: provider result arrives after external work starts
  Classify --> Committed: pure outcome and CAS commit
  Issued --> Reconcile: restore without recorded outcome
  Reconcile --> Committed: known outcome classified and committed
  Reconcile --> Unknown: no reliable lookup or classification
  Unknown --> [*]: application-visible terminal outcome; no automatic retry
  Committed --> Committed: duplicate delivery absorbed
  Classify --> Reconcile: uncertain provider outcome
```

### Assumptions

- The scope is the full v13 compiler, runtime, process, migration, and permanent-verification work stated above.
- tsrs is the selected compiler frontend and the upstream XState/Effect integration is owned as first-party source instead of adding `@xstate/effect`; native TypeScript is only the compiler fallback if tsrs fails the acceptance corpus.
- Permanent tests use only deterministic local resources and run in the existing local and CI verification paths.
- A stale snapshot returns a tagged refusal to the caller; automatic reload/retry policy remains application behavior and is not invented by the library.

### Risks and Dependencies

| Risk                                                   | Consequence                                                   | Mitigation                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| tsrs beta/native API parity differs on Effect generics | Compiler cannot accept valid workflows or diagnostics diverge | U2 acceptance gate, native-TypeScript comparison, one frontend retained                 |
| XState prerelease snapshot fields change upstream      | Persisted snapshots drift from the fork baseline              | Pin the source revision, own the versioned codec, and prove restoration before adoption |
| Restart repeats an accepted external call              | Duplicate provider effect                                     | Persist intent first and reconcile uncertain outcomes                                   |
| Mixed source files contaminate mutation scope          | Shell/process mutations hide real decision survivors          | Mutate emitted pure ESM only                                                            |
| Old and new authorities overlap                        | Contradictory diagnostics and suppressions                    | Replacement acceptance before isolated old-rule deletion                                |
| Consumer migration misses an undeclared reference      | Workspace and npm versions coexist accidentally               | Manifest search, source-literal inventory, consumer checks                              |

---

## Implementation Units

### PR1: Pin current consumers to the published baseline

- **Waits on:** Nothing; this PR must merge before compiler or runtime changes.

### U1. Decouple consumers from the workspace package

- **Goal:** Keep both current consumers on a stable published contract while v13 changes the workspace package.
- **Requirements:** R1, R2; AE1.
- **Files:** `packages/sim/differential-spec/package.json`, `packages/trace/trace-spec/package.json`, `.changeset/` (patch intent naming both consumers), `pnpm-lock.yaml`.
- **Approach:** Set both dependency declarations to `^12.2.7`, preserving the range the current `workspace:^` packs as rather than tightening it to `12.2.7`. Add one `patch` changeset intent naming `@systemfsoftware/differential-spec` and `@systemfsoftware/trace-spec` with a consumer-observable body only. Regenerate the lockfile so both entries leave `link:../../effect-cell-types` and resolve registry version `12.2.7`. Leave the local package and consumer sources unchanged.
- **Test scenarios:**
  - Registry resolution returns 12.2.7 for both consumers, both manifests declare `^12.2.7`, and `pnpm-lock.yaml` carries specifier `^12.2.7` with version `12.2.7` for both consumers and no workspace `link:` entry.
  - Existing differential-spec and trace-spec typechecks and behavior suites pass without source edits.
  - Changeset Check (`changeset-management check`, `release.jsonc` `gate`) accepts the patch intent; both manifests' turbo `build` hashes changed, so both publishable consumers need the intent.
- **Verification:** Consumer package typechecks and tests; `pnpm install --frozen-lockfile`; lockfile inspection; Changeset Check gate on the PR; no compiler or runtime files changed.
- **Dependencies:** None.

### PR2: Establish the tsrs compiler frontend and manifest contract

- **Waits on:** PR1 merged, so consumer baselines cannot resolve the changing workspace package.

### U2. Select one frontend and define architectural markers

- **Goal:** Prove that one compiler frontend can resolve and emit the real Effect-heavy workflow corpus, and define the manifest consumed by every later unit.
- **Requirements:** R3, R4, R7; AE2; KTD1, KTD2.
- **Files:** `packages/cell-compiler/package.json`, `packages/cell-compiler/tsdown.config.ts`, `packages/cell-compiler/src/mod.ts`, `packages/cell-compiler/src/Compiler.ts`, `packages/cell-compiler/src/Manifest.schema.ts`, `packages/cell-compiler/test-types/manifest-surface.tst.ts`, `packages/cell-compiler/tests/compiler-frontend.integration.test.ts`, `packages/cell-compiler/tests/__fixtures__/`, `packages/cell-compiler/etc/cell-compiler.api.md`, `pnpm-workspace.yaml`, `package-layers.json`, `pnpm-lock.yaml`, `.changeset/`.
- **Approach:** Place the cross-family package at `packages/cell-compiler` under REPO-S5 and map it to the `core` layer in `package-layers.json` (the repo layer tool refuses an unmapped package). Define test, test:types, and typecheck scripts, and generate exports through tsdown rather than hand-editing them. Build the smallest public compiler entry and versioned manifest whose envelope carries stable workflow identity, `Workflow.make` decision markers (role, symbol, source span, emitted path), source and emitted paths, and compiler-input hashes; schema references, reachable pure symbols, and piped-shell/process marker roles are added by U3/U4/U5 against this record shape. Discover call sites by scanning the project's tsconfig program/source roots, never by package entrypoint exports. Run approved tsrs against the real trace workflow modules, including unexported ones; if it fails, run the identical corpus through native TypeScript. Keep one frontend and delete all abandoned spike code. Use a `pnpm change --bump minor` first-release intent containing consumer-observable facts only, and record in the PR body that a package new to npm needs its name reserved and the release workflow trusted from a person's npm session (operational prerequisite before release, not before merge). Serialize lockfile updates after U1 to avoid parallel writers.
- **Test scenarios:**
  - Aliased and barrel-reached workflow symbols resolve across snapshots without filename rules.
  - Unexported workflow modules that no package entrypoint exports — `settle-remote-read.workflow.ts`, the other `trace-spec` workflow modules imported only by relative-path property tests, and differential-spec's `judge-dual-exits.workflow.ts` and `select-disagreement-attempt.workflow.ts` (imported by `DualExecutionSupervisor.ts`) — are discovered from the project source roots.
  - The existing `settleRemoteRead`, relation-verdict, and `combine-any-relations` workflows, which construct locally declared `Schema.TaggedClass` variants with `new` inside `Workflow.make` and declare `{} as const`, produce zero semantic diagnostics and byte-identical ESM in two runs.
  - One file with two `Workflow.make` decision roots and plain helpers yields two decision markers and no split diagnostic; its marker fixtures pin the manifest record shape that U4's piped-shell and U5's process marker roles must satisfy.
  - `manifest-surface.tst.ts` proves recursive schema annotations carry no Effect service requirement and rejects an unbranded marker.
  - The manifest schema requires stable workflow identity, decision marker records, source and emitted paths, and compiler-input hashes; schema references and reachable pure symbols fields are reserved for U3.
  - If both frontends fail any case, the unit stops and downstream units do not start.
- **Verification:** `cell-compiler` typecheck, test:types, and integration tests; API report and package surface checks.
- **Dependencies:** U1.
- **Flow realisation:** F4 frontend and manifest prerequisites.

### PR3: Enforce transitive purity through CLI and Vite

- **Waits on:** PR2 merged with exactly one frontend and a stable manifest.

### U3. Implement pure-graph validation and the Vite adapter

- **Goal:** Reject every supported impurity class with actionable diagnostics and expose identical compiler outcomes through direct and Vite entrypoints.
- **Requirements:** R3–R7; AE3, AE4, AE10, AE11; KTD1–KTD3.
- **Files:** `packages/cell-compiler/src/Discovery.ts`, `packages/cell-compiler/src/PureIR.ts`, `packages/cell-compiler/src/Diagnostics.ts`, `packages/cell-compiler/src/vite.ts`, `packages/cell-compiler/src/mod.ts`, `packages/cell-compiler/tests/compiler-diagnostics.integration.test.ts`, `packages/cell-compiler/tests/compiler-emission.integration.test.ts`, `packages/cell-compiler/tests/vite-plugin.integration.test.ts`, `packages/cell-compiler/tests/__fixtures__/transitive-clock/`, `packages/cell-compiler/tests/__fixtures__/dynamic-escapes/`, `packages/cell-compiler/tests/__fixtures__/dmmf-corpus/`, `packages/cell-compiler/tsdown.config.ts`.
- **Approach:** Extend project-wide discovery in `Discovery.ts` (tsconfig/source-root scan, no entrypoint-export requirement) and extend the U2 manifest schema with `schemaReferences` and `reachablePureSymbols` plus per-root reachable symbol sets produced by the pure graph. Use default-deny lowering from each decision root in `PureIR.ts`: classify `new LocallyDeclaredSchemaClass(...)` as a pure construction node, allow `as const`, and reject reflective/dynamic escape nodes. Preserve complete chains and emit nothing after rejection. Invoke the same compiler from Vite `buildStart` and watch invalidation; never run an independent checker in `transform`. Treat the Vite adapter as new code; there is no existing Vite plugin in this repository on current `origin/main` (Vite `^8.4.1` comes from the workspace catalog).
- **Test scenarios:**
  - Clock, randomness, I/O, mutation, async, unchecked type assertions other than `as const`, suppressions, unresolved symbols, dynamic imports, `eval`, `Function`, and reflective or dynamic constructor escapes (`Reflect.construct`, `.constructor.constructor`, `new` on an unresolved or non-local symbol) fail before emission with root, chain, span, rule, and shell replacement.
  - A locally declared `Schema.TaggedClass` constructed with `new` inside a workflow and a `{} as const` static brand are accepted as opaque schema primitives; `PureIR` classifies `new LocalSchemaClass(...)` as a pure construction node and rejects `.constructor` property access.
  - Human-readable and JSON diagnostics carry the same root, chain, span, rule, and shell replacement.
  - Adapted `make-body-purity`, `make-file-location`, and `decision-code-imports` fixtures from `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/src/rules/__tests__/` fail for the same semantic reason through the public compiler entry, creating the deletion proof trail for U8's superseded `oxlint-plugin-dmmf-workflow` plugin.
  - Adapted `module-origin` cases prove that canonical symbol origin, not source paths, controls acceptance and rejection; `module-origin.ts` is a shared helper module retained by U8, not a deleted rule.
  - The manifest adds `schemaReferences` and `reachablePureSymbols` for each compiled workflow, mapping each reached symbol to its source span and emitted artifact.
  - Valid Effect `Array`, `Option`, `Match`, `Result`, `Schema`, and plain helpers emit with requirement-literal outcomes left to U4's host execution tests. Approved Effect exports remain opaque primitives; lowering does not traverse their package internals.
  - Direct CLI, Vite development, and Vite build return identical diagnostics and manifest hashes for accepted and rejected fixtures.
  - Repeated compilation and an unrelated-file watch event produce byte-identical output; a reachable edit invalidates it. Unchanged inputs skip emission through the manifest input hash.
- **Verification:** Compiler unit/integration suites, package surface checks, and old-rule falsification corpus results recorded before deletion.
- **Dependencies:** U2.
- **Flow realisation:** F2 compiled-decision prerequisite; F4 complete rejection flow.

### PR4: Upgrade the cell runtime to v13

- **Waits on:** PR3 merged so the runtime executes only validated emitted workflows.

### U4. Deliver piped typestate commands and transactional capabilities

- **Goal:** Execute compiled workflows through the five-phase command contract while making illegal composition and missing services unrepresentable.
- **Requirements:** R4, R7–R10, R15; AE2, AE5, AE6, AE10; KTD2, KTD5.
- **Files:** `packages/effect-cell-types/src/Workflow.ts`, `packages/effect-cell-types/src/Sandwich.ts`, `packages/effect-cell-types/src/Cell.ts`, `packages/effect-cell-types/src/mod.ts`, `packages/effect-cell-types/test-types/cells-surface.tst.ts`, `packages/effect-cell-types/test-types/workflows-surface.tst.ts`, `packages/effect-cell-types/test-types/writer-surface.tst.ts`, `packages/effect-cell-types/tests/pipeline-execution.integration.test.ts`, `packages/effect-cell-types/tests/cell-context.integration.test.ts`, `packages/effect-cell-types/tests/writer-release.conformance.test.ts`, `packages/effect-cell-types/etc/effect-cell-types.api.md`, `packages/cell-compiler/src/Manifest.schema.ts`, `packages/cell-compiler/src/Discovery.ts`, `packages/cell-compiler/tests/compiler-frontend.integration.test.ts`, `.changeset/`.
- **Approach:** Preserve schema and decision-family contracts, and preserve `Blueprint` and `Handle` public contracts unchanged (the API report proves `Blueprint.ts` and `Handle.ts` exports do not change; trace-spec's `observation-window.blueprint.ts` and `observation-window.handle.ts` depend on them). Replace imperative authored orchestration with piped typestate, execute emitted ESM, thread store-minted capabilities without erasing `R`, and record the piped-cell constructor as a shell marker role in the compiler manifest (excluded from emitted pure ESM).
- **Test scenarios:**
  - `cells-surface.tst.ts` refuses reordered/skipped phases, forged transactional capabilities, and authored `Effect.gen` shell composition, replacing `sandwich-shell-is-straight-line` before U8 deletes it; `writer-surface.tst.ts` refuses missing or extra writers; `workflows-surface.tst.ts` refuses foreign decisions and invalid state payloads; an omitted service remains in `R` and fails provision.
  - A piped-cell constructor in a source file that also holds a `Workflow.make` decision root records a shell marker in the manifest, emits no shell code into pure ESM, and triggers no split diagnostic (U4's share of AE10).
  - `etc/effect-cell-types.api.md` shows `Blueprint` and `Handle` unchanged from the v12 report.
  - Valid commands return expected typed outcomes; the Effect host executes emitted workflows using `Array`, `Option`, `Match`, `Result`, `Schema`, and plain helpers and returns the expected domain decision. Malformed input returns `CommandRejected`; decision errors and shell infrastructure failures remain distinct.
  - Provider calls cannot typecheck inside the transaction; command defects produce no write.
  - Existing writer release and context suites retain their behavior through the published surface.
- **Verification:** `effect-cell-types` typecheck, test:types, tests, API and package checks; major changeset present.
- **Dependencies:** U3.
- **Flow realisation:** F2 runtime execution.

### PR5: Add durable Effect processes

- **Waits on:** PR4 merged so process steps use the v13 command contract.

### U5. Implement actor ownership, snapshots, and recovery

- **Goal:** Provide durable XState/Effect processes with explicit service requirements, scoped cleanup, CAS persistence, and honest recovery.
- **Requirements:** R4, R7, R11–R15; AE7, AE10, AE12; KTD2, KTD6, KTD7.
- **Files:** `packages/effect-process/package.json`, `packages/effect-process/tsdown.config.ts`, `packages/effect-process/src/mod.ts`, `packages/effect-process/src/Process.ts`, `packages/effect-process/src/Actor.ts`, `packages/effect-process/src/ProcessSnapshot.schema.ts`, `packages/effect-process/src/ProcessStore.ts`, `packages/effect-process/src/MemoryProcessStore.ts`, `packages/effect-process/test-types/actor-surface.tst.ts`, `packages/effect-process/tests/process-store.conformance.test.ts`, `packages/effect-process/tests/actor-service.integration.test.ts`, `packages/effect-process/tests/process-recovery.integration.test.ts`, `packages/effect-process/tests/timer-restoration.integration.test.ts`, `packages/effect-process/etc/effect-process.api.md`, `packages/effect-process/LICENSE`, `packages/effect-process/NOTICE`, `packages/cell-compiler/src/Manifest.schema.ts`, `packages/cell-compiler/src/Discovery.ts`, `pnpm-workspace.yaml`, `package-layers.json`, `pnpm-lock.yaml`, `.changeset/`.
- **Approach:** Place the cross-family package at `packages/effect-process` under REPO-S5, map it to the `core` layer in `package-layers.json` (the repo layer tool refuses an unmapped package), and define test, test:types, and typecheck scripts. Fork `@xstate/effect` 1.0.0-beta.6 at commit `3d47cfc2016098a8034de5ab6cd3f0152a8a50a1` with `xstate` 6.0.0-beta.9; add both to the `pnpm-workspace.yaml` catalog (mode `prefer`) and record both versions, the exact upstream source revision, preserved license, and NOTICE in `packages/effect-process/NOTICE`. Generate exports through tsdown, add the CAS envelope and in-memory store, commit intent before running external Effects, and record the process constructor as a process marker role in the compiler manifest (excluded from emitted pure ESM). Keep XState core unmodified and do not depend on `@xstate/effect`. Add a `pnpm change --bump minor` first-release intent containing consumer-observable facts only, and record the npm name-reservation/trust prerequisite in the PR body. U5 owns AE12 timer restoration under a controlled Clock; U7 covers process restart and recovery through the consumer entry.
- **Test scenarios:**
  - A process declaration in a source file that also holds a `Workflow.make` decision root and a piped shell records a process marker, emits no process code into pure ESM, and triggers no split diagnostic, closing AE10's full one-file composition.
  - `NOTICE` records both pinned upstream versions and the source revision beside the preserved license; no runtime dependency on `@xstate/effect` exists.
  - Actor services remain in `R` until the composition root and runtime disposal interrupts hosted Effects.
  - Store laws cover successful CAS, stale refusal, duplicate absorption, and independent instances.
  - Restore after provider acceptance without an outcome commit enters reconciliation with the same key and issues no blind repeat; when no stable-key lookup exists, the process stops at terminal unknown without another outbound call.
  - Duplicate delivery produces no additional transition, snapshot commit, or outbound effect.
  - A mid-quiet-period snapshot restored under a controlled Clock fires at the recorded deadline value, never early; stale snapshot writes remain tagged refusals.
  - `actor-surface.tst.ts` rejects a business-predicate machine callback and accepts closed decision and lifecycle tags.
- **Verification:** `effect-process` typecheck, test:types, store contract and actor integration suites, API and package checks.
- **Dependencies:** U4.
- **Flow realisation:** F3 durable process and recovery.

### PR6: Move mutation verification to emitted pure artifacts

- **Waits on:** PR5 merged to preserve the single stack; PR3 and PR4 supply the technical compiler/runtime prerequisites. Evaluator-only PR contains no runtime implementation.

### U6. Derive mutation targets from compiler manifests

- **Goal:** Mutate exactly the pure behavior production executes, never shells, processes, or unreachable code from mixed source files.
- **Requirements:** R15; AE8, AE10; KTD4, KTD9.
- **Files:** `packages/toolchain/stryker-config/lib/base.js`, `packages/toolchain/stryker-config/lib/base.d.ts`, `packages/toolchain/stryker-config/README.md`, `packages/toolchain/stryker-config/vitest.config.ts`, `packages/toolchain/stryker-config/tests/manifest-mutation.test.ts`, `packages/toolchain/stryker-config/package.json`, `packages/toolchain/stryker-config/tsconfig.json`, `packages/toolchain/stryker-config/tsconfig.test.json`, `.changeset/`.
- **Approach:** Replace the workflow filename glob (and the `workflowMutate` export) with a manifest-derived emitted-ESM target projection and retain existing reporter/threshold behavior. Because the package currently has only `typecheck` and `attw` scripts and no `test` script or vitest devDependency, add `"test": "vitest run"`, catalog `vitest` and workspace `@systemfsoftware/vitest-config` devDependencies, a `vitest.config.ts` over the shared config, and a `tsconfig.test.json` included by `tsconfig.json` so `pnpm check:local` typechecks and runs `tests/manifest-mutation.test.ts`. Add a `patch` changeset intent for `@systemfsoftware/stryker-config`, plus a `patch` intent for each dependent package whose packed `workspace:^` specifier changes (the Changeset Check `packed-manifest` job names them). Do not run local mutation; CI evaluates actual survivors.
- **Test scenarios:**
  - A mixed source file emits pure targets for reached decisions and helpers but no targets for its shell, process, or unreachable formatter.
  - Two roots in one file produce their exact emitted target set without duplicate shared-helper entries.
  - Empty pure output yields no mutation script/target, matching current package behavior.
  - Target resolution maps a mutant back to the manifest-recorded source span of `settleRemoteRead`, not to a shell or process span.
- **Verification:** `stryker-config` typecheck and `test` script (manifest-projection tests) through the package's normal `pnpm check:local` command; Changeset Check; advisory Mutation workflow evaluated in CI after the PR.
- **Dependencies:** U5 for stack order; U3 and U4 for technical prerequisites.

### PR7: Migrate consumers and retain the realistic integration suite

- **Waits on:** PR4–PR6 merged so consumers, recovery, and mutation all use the v13 contracts.

### U7. Prove v13 through existing consumer workloads

- **Goal:** Migrate both consumers and keep the full trace-review stack under permanent test.
- **Requirements:** R2, R18; AE1, AE9; KTD8.
- **Files:** `packages/sim/differential-spec/package.json`, `packages/sim/differential-spec/tests/`, `packages/trace/trace-spec/package.json`, `packages/trace/trace-spec/vitest.config.ts`, `packages/trace/trace-spec/tsdown.config.ts`, `packages/trace/trace-spec/tsconfig.test.json`, `packages/trace/trace-spec/tests/settlement.trace.test.ts`, `packages/trace/trace-spec/tests/remote-trace-contract.trace.test.ts`, `packages/trace/trace-spec/tests/trace-observation.trace.test.ts`, `packages/trace/trace-spec/tests/process-recovery.trace.test.ts` (new), `packages/trace/trace-spec/src/observation-window.blueprint.ts`, `packages/trace/trace-spec/src/observation-window.handle.ts`, `packages/trace/trace-spec/tests/__fixtures__/loopback-store.fixture.ts`, `packages/trace/trace-spec/tests/__fixtures__/remote-store.ts`, `pnpm-lock.yaml`, `.changeset/`.
- **Approach:** Move both consumers from their npm baseline to v13 workspace contracts, add `@systemfsoftware/cell-compiler` and `@systemfsoftware/effect-process` to trace-spec devDependencies, and compile the existing unexported workflow modules unchanged in domain logic through the compiler's project-wide discovery (no new package entrypoint exports). Wire the compile step into trace-spec's `package.json`: a `compile:workflows` script runs the public compiler entry over trace-spec's source tsconfig, emitting to the git-ignored `artifacts/workflows/` directory, and the `test` script runs it before `vitest run`. The permanent suite reads the emitted path and manifest identity/hash from the compiler result, imports the emitted `.mjs` by file path (escaping the `@systemfsoftware/source` condition that resolves package imports to `src/mod.ts`), and executes it behind the piped shell; `vitest.config.ts` keeps the source condition for package imports while the suite loads emitted artifacts by file path, `tsconfig.test.json` includes the test sources importing those artifacts, and `tsdown.config.ts` keeps the library entry `./src/mod.ts` and leaves `artifacts/` out of the package build. Reuse the existing loopback/remote-store fixtures to drive one consumer entry and a real local HTTP peer. U4 preserves `Blueprint` and `Handle` contracts unchanged, so `observation-window.blueprint.ts` and `observation-window.handle.ts` are owned here only if a migration adjustment proves necessary. U7 owns process restart/recovery through the consumer entry; U5 owns AE12 timer restoration.
- **Test scenarios:**
  - `compile:workflows` compiles the real `settle-remote-read`, `combine-relation-verdicts`, `negate-relation-verdict`, `combine-any-relations`, `judge-edge-placement`, and `judge-tempo-answer` workflow modules through the public compiler entry without toy replacements or new entrypoint exports, emits `.mjs` artifacts plus a manifest with stable workflow identities and compiler-input hashes, and two runs are byte-identical.
  - The trace domain cases execute the emitted ESM artifacts behind the piped shell (resolved from the manifest's emitted path, not the `src/` modules), and `observation-window.blueprint.ts` / `observation-window.handle.ts` pass their existing conformance suites unchanged against the preserved `Blueprint`/`Handle` contracts.
  - Existing differential-spec and trace-spec suites pass with requirement-literal expected outcomes.
  - Duplicate and out-of-order spans deduplicate; quiet, empty, and partial cases produce `ReadSettled`, `ReadAbsent`, and `ReadUnfinished` correctly; hard breaks outrank soft breaks.
  - Malformed, throttled, disconnected, and delayed peer results produce only their defined tagged outcomes.
  - `process-recovery.trace.test.ts` restarts at issued, accepted-uncommitted, and snapshot boundaries, preserves operation identity, reconciles uncertainty, and proves duplicates add no effect. A concurrent or stale snapshot write through the consumer entry returns the tagged stale-write outcome and commits nothing. Original-deadline timer restoration remains U5's AE12 proof and is not restated here.
  - Any need to replace domain workflows with toys, erase `R`, or skip recovery fails this unit rather than narrowing its workload.
- **Verification:** Both consumers' typechecks and behavior suites; `pnpm --filter @systemfsoftware/trace-spec compile:workflows`, typecheck, `test:types`, and `test` (which runs the compile step first) in the package's normal test command and CI; Changeset Check for consumer dependency and packed-manifest updates.
- **Dependencies:** U3, U4, U5, U6.
- **Flow realisation:** F1 consumer migration to v13; F5 complete permanent trace-review flow.

### PR8: Remove superseded evaluator authorities

- **Waits on:** PR7 merged with replacement acceptance green; evaluator and doctrine changes remain separate from runtime implementation.

### U8. Delete suffix authorities

- **Goal:** Leave one compiler and one orchestration model by deleting the superseded evaluator authorities.
- **Requirements:** R16, R17; AE8; KTD9.
- **Files:** `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/`, `packages/oxlint-presets/oxlint-config-dmmf/`, `decision-code.json`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/src/rules/sandwich-shell-is-straight-line.ts`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/src/rules/sandwich-shell-is-straight-line.config.ts`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/src/rules/__tests__/sandwich-shell-is-straight-line.test.ts`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/src/index.ts`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/src/rules/kernel-boundary.ts`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/etc/oxlint-plugin-cell-architecture.api.md`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/README.md`, `packages/oxlint-presets/oxlint-config-recommended/src/index.ts`, `packages/oxlint-presets/oxlint-config-recommended/package.json`, `packages/oxlint-presets/oxlint-config-cell-architecture/package.json` (only if its manifest changes), `packages/oxlint-plugin/AGENTS.md`, `package-layers.json`, `packages/toolchain/vitest-config/lib/base.js`, `.github/AGENTS.md`, `pnpm-lock.yaml`, `.changeset/`.
- **Approach:** Delete `oxlint-plugin-dmmf-workflow` and `oxlint-config-dmmf` after U3's named fixture corpus and U7's consumer acceptance pass. Delete only the `sandwich-shell-is-straight-line` rule, config, test, registration (recommended rules and rules export), API report entry, README row, and its comment mention in `kernel-boundary.ts` (which stays for `medium-owns-no-recovery`). Keep `module-origin.ts` and its shared helpers: it is not a rule and eight surviving rules import it (`cell-file-exports-cell-only`, `handle-definition-stays-private`, `handle-exports-guard`, `kind-file-construction`, `kind-file-declares-no-service`, `kind-file-holds-no-module-state`, `kind-record-minted-by-kind`, `module-scope`). Remove the dmmf import, `jsPlugins` spread, and `extends` entry from `oxlint-config-recommended/src/index.ts` and its `@systemfsoftware/oxlint-config-dmmf` dependency. Remove both deleted packages from `package-layers.json`, remove the `@systemfsoftware/oxlint-plugin-dmmf-workflow` entry from `vitest-config/lib/base.js` `guardExemptions`, delete the now-orphaned `decision-code.json`, and update `.github/AGENTS.md`'s mutation consumer prerequisite from the `src/**/*.workflow.ts` filename condition to U6's manifest-derived emitted-ESM target set. Remove EW1 from `packages/oxlint-plugin/AGENTS.md`. Ship named release intents: final `major` intents for deleted `@systemfsoftware/oxlint-plugin-dmmf-workflow` and `@systemfsoftware/oxlint-config-dmmf`; `major` for `@systemfsoftware/oxlint-plugin-cell-architecture` (rule removed) and `@systemfsoftware/oxlint-config-recommended` (dmmf preset and plugin removed); `patch` for `@systemfsoftware/vitest-config` (guard exemption removed); and `patch` for every other publishable package whose packed `workspace:^` specifier changes because a named package bumps, derived from the Changeset Check `packed-manifest` job. Evaluator-only changes land as their own commits separate from runtime work (KTD9); observe the replacement acceptance gate red before and green after. No aliases or retained suffix mode.
- **Test scenarios:**
  - Remaining Oxlint suites pass without references to deleted authorities; `module-origin.ts` and all eight importing rules remain and pass their RuleTester suites.
  - Repository search finds no old purity registration, archived dependency instruction, dmmf preset or plugin reference, orphaned `decision-code.json`, or filename-based mutation authority; `packages/oxlint-presets/oxlint-config-recommended` tests resolve plugins without dmmf.
  - `pnpm gate:layers` passes with the deleted packages removed from `package-layers.json`, and Changeset Check accepts the named intents and packed-manifest cascades.
  - Evaluator changesets describe only consumer-visible rule and configuration changes.
- **Verification:** `pnpm check:local` on the PR head (covering affected plugin/preset/vitest-config suites, `gate:layers`, and Changeset Check) and the stacked PR chain's CI watches.
- **Dependencies:** U3, U4, U6, U7.

### PR9: Update the major-version documentation and release intent

- **Waits on:** PR8 merged so documentation describes the sole surviving contracts.

### U9. Document the v13 public surface and migration

- **Goal:** Give consumers accurate v13 concepts, examples, and breaking-change notes without reintroducing file taxonomy.
- **Requirements:** R16, R17; KTD8, KTD9.
- **Files:** `packages/effect-cell-types/README.md`, `packages/effect-cell-types/AGENTS.md`, `packages/cell-compiler/README.md`, `packages/effect-process/README.md`, `packages/cell-compiler/tests/readme-examples.integration.test.ts`, `CONCEPTS.md`, `compound-packs/cell-architecture/`, `.changeset/`.
- **Approach:** Document semantic markers, one-file colocation, emitted pure membership, the owned actor fork, and permanent verification; remove parallel-package and mandatory-suffix instructions.
- **Test scenarios:**
  - `readme-examples.integration.test.ts` compiles and executes the public README examples against v13.
  - Documentation contains no `@xstate/effect` runtime dependency, parallel cell-types package, or mandatory filename suffix.
  - `CONCEPTS.md` defines decision code and mutation membership by the emitted manifest, and the major changeset describes only consumer-visible breaking changes and migration.
- **Verification:** Documentation example integration test, API/package checks, and final `pnpm check:local`.
- **Dependencies:** U8.

---

## Verification Contract

| Surface                | Permanent proof                                                                                                                                       | Command or gate                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Consumer baseline (U1) | Registry resolution for both consumers, patch intents, Changeset Check                                                                                | `pnpm install --frozen-lockfile`, lockfile inspection, Changeset Check                                |
| `cell-compiler`        | Type surface, symbol discovery, rejection diagnostics, deterministic emission, one-file markers, Vite dev/build parity                                | `pnpm --filter @systemfsoftware/cell-compiler typecheck`, `test:types`, and `test`                    |
| `effect-cell-types`    | Type refusals, five-phase behavior, exhaustive writes, service requirements, API compatibility report                                                 | `pnpm --filter @systemfsoftware/effect-cell-types typecheck`, `test:types`, and `test`                |
| `effect-process`       | Store laws, actor scope and services, uncertain recovery, duplicates, timer restoration                                                               | `pnpm --filter @systemfsoftware/effect-process typecheck`, `test:types`, and `test`                   |
| `trace-spec`           | Existing domain outcomes plus permanent full-stack local-peer recovery matrix; real workflows compiled to emitted ESM executed behind the piped shell | `pnpm --filter @systemfsoftware/trace-spec compile:workflows`, `typecheck`, `test:types`, and `test`  |
| `differential-spec`    | Existing differential behavior before and after v13 migration                                                                                         | `pnpm --filter @systemfsoftware/differential-spec typecheck` and `test`                               |
| `stryker-config`       | Manifest-to-emitted-target projection and source attribution                                                                                          | Package typecheck and manifest tests; actual mutation score only in the advisory CI Mutation workflow |
| Oxlint presets/plugins | Remaining rules pass after superseded authorities are deleted                                                                                         | Affected package test, typecheck, and lint tasks                                                      |
| Whole change           | Final integrated static and behavior verification                                                                                                     | `pnpm check:local` after the last edit and stacked PR CI watches                                      |

## Definition of Done

- U1 pins both consumers to `^12.2.7` with patch intents; registry lockfile resolution and Changeset Check are green before any v13 workspace change reaches consumers.
- Discovery is project-wide over tsconfig/source roots; unexported real workflow modules compile without new entrypoint exports.
- U5 owns original-deadline timer restoration; U7 compiles and executes the real emitted ESM behind the piped shell and owns process recovery through the consumer entry.
- Exactly one compiler frontend, one compiler authority, one actor integration, and one orchestration model remain; abandoned spikes, alternate implementations, and any runtime dependency on `@xstate/effect` are deleted.
- Every feature-bearing unit has its named permanent tests passing through the published surface; type-enforced states use tstyche rather than runtime substitutes.
- One source file may hold multiple markers without a split; emitted pure ESM contains no shell, process, or unreachable presentation code.
- Existing trace and differential workloads pass without simplified domain replacements or hidden Effect requirements.
- Recovery proves accepted-unrecorded reconciliation, duplicate absorption, stale-write refusal, and original-deadline timer restoration.
- Old DMMF and suffix authorities are removed only after replacement acceptance, with evaluator changes isolated.
- Consumer documentation, `CONCEPTS.md`, pack rules, API reports, and the major changeset describe the actual v13 behavior.
- `pnpm check:local` passes after the final edit, every stacked PR is reviewed and green, and no abandoned-attempt code remains in the diff.

---

## Sources / Research

- `packages/effect-cell-types/src/Workflow.ts`, `src/Sandwich.ts`, `src/Cell.ts`, `tests/`, and `test-types/` — current public contracts and permanent verification baseline.
- `packages/trace/trace-spec/src/settle-remote-read.workflow.ts`, `combine-relation-verdicts.workflow.ts`, `negate-relation-verdict.workflow.ts`, `combine-any-relations.workflow.ts`, `judge-edge-placement.workflow.ts`, `judge-tempo-answer.workflow.ts`, and `packages/sim/differential-spec/src/core/judge-dual-exits.workflow.ts`, `select-disagreement-attempt.workflow.ts` — real Effect `Array`, `Option`, `Match`, `Result`, and schema workload, all unexported from their package entrypoints and discovered project-wide.
- `packages/trace/trace-spec/src/mod.ts`, `packages/sim/differential-spec/src/mod.ts`, and `packages/sim/differential-spec/src/core/DualExecutionSupervisor.ts` — entrypoint export surface and relative-import call sites showing why entrypoint discovery cannot reach the workflow corpus.
- `pnpm-workspace.yaml` catalog (`vite: ^8.4.1`) and the Vite plugin API — the cell-compiler Vite adapter is new; no existing Vite plugin exists on current `origin/main` (`packages/schema/` is empty after the effect-schema packages moved out).
- `packages/trace/trace-spec/{package.json,tsdown.config.ts,vitest.config.ts,tsconfig*.json,.gitignore}` — current build/test wiring and the `@systemfsoftware/source` condition that resolves imports to `src/mod.ts`.
- `packages/toolchain/stryker-config/{package.json,tsconfig*.json,lib/base.js,lib/base.d.ts}`, `packages/toolchain/tsconfig/{package.json,vitest.config.ts,tsconfig.test.json}` — current manifest (no `test` script or vitest devDependency), whole-file `src/**/*.workflow.ts` mutation authority replaced by U6, and the toolchain package test-wiring pattern.
- `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/`, `packages/oxlint-presets/oxlint-config-dmmf/`, `packages/oxlint-presets/oxlint-config-recommended/`, `packages/toolchain/vitest-config/lib/base.js`, `package-layers.json`, `.github/AGENTS.md`, `packages/oxlint-plugin/AGENTS.md`, `.github/workflows/changeset-check.yml`, `release.jsonc`, and `.changeset/README.md` — old authorities and every surviving importer, registry, preset, layer-map, lockfile, and changeset gate surface.
- `repos/effect/packages/effect/SCHEMA.md` — vendored Effect 4 recursive schema documentation.
- [tsrs Node API](https://github.com/oxc-project/tsrs/blob/main/docs/NODE_API.md) — snapshot symbols, project diagnostics, lifecycle, and coverage gaps.
- [tsrs emit documentation](https://github.com/oxc-project/tsrs/blob/main/docs/EMIT.md) — deterministic emit design and non-fast behavior.
- [Vite plugin API](https://vite.dev/guide/api-plugin) — `buildStart`, watch behavior, and per-module hook distinctions.
- [Upstream XState Effect actors at the pinned fork baseline](https://github.com/statelyai/xstate/blob/3d47cfc2016098a8034de5ab6cd3f0152a8a50a1/packages/xstate-effect/docs/actors.md) — scoped services, snapshot restoration, deadlines, restart semantics, and requirements inference for the first-party process integration.
- [Effect 4 recursive schemas](https://github.com/Effect-TS/effect-smol/blob/main/packages/effect/SCHEMA.md#recursive-schemas) — explicit `Schema.Codec` annotations for recursive data.
- Third-party source limitation: `repos/` on current `origin/main` contains `repos/effect`, `repos/ttsc`, `repos/alchemy`, `repos/typia`, `repos/constitution`, and `repos/worktrunk-scripts`. Recursive-schema questions are settled from `repos/effect/packages/effect/SCHEMA.md`; neither `@xstate/effect`/`xstate` nor `tsrs` is vendored under `repos/`, so those linked upstream documents are external planning evidence rather than vendored-tree verification.
- Research coverage limit: only part of `docs/solutions/` was inspected; direct repository and primary-doc evidence above governs the plan.
