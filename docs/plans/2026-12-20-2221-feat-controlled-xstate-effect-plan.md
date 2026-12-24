---
title: Controlled XState Effect - Plan
type: feat
date: 2026-12-20
topic: controlled-xstate-effect
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Controlled XState Effect - Plan

## Goal Capsule

- **Objective:** Effect users can run a program that waits, races and does outside work with named states and pure `Workflow` decisions, with every service supplied by the caller and no error or requirement left on the run.
- **Means:** One owned package, `@systemfsoftware/effect-machine`, over a fixed vendored XState v6 beta. It takes in the pure `Workflow` decision and exposes `Machine.Service`, `Machine.work`, `Machine.wait`, `Machine.make` and `Machine.run`. `RemoteObservation` in `trace-spec`, which now lives in `systemfsoftware/testing`, runs on it as the real caller once this package is on npm. Existing consumers keep the published `effect-cell-types` and lint preset from npm.
- **Product authority:** This plan covers `effect-machine`, which absorbs `effect-cell-types`, and the lint plugins and presets that enforce its rules.
- **Open blockers:** None.
- **Deferred:** Snapshot restore (R9, R18), keyed writes (R10), and the remaining filename rules (R12 to R14). See Deferred below.

---

## Product Contract

### Problem Frame

A multi-step operation assembles its own state, clocks, retries and recursion. `RemoteObservation` shows the result: a pure settlement decision sits inside a hand-written polling loop whose states and transitions are implicit. XState supplies child work, cancellation and timers, but its raw API lets a transition be written in many places and does not bound a state's work or wait.

Earlier designs of this package are removed. The current design declares each state as bounded work or a bounded wait, passes work answers through one `Workflow` decision, and saves nothing between states.

### Key Decisions

- **One `Workflow` decision, not one callback for each transition.** `Machine.work` requires `decide: { workflow, command }`; the library decodes the answer and passes it to the `Workflow` decision. The `on` record answers every decision tag, every failure tag, `Undecodable` and `TimedOut`. Governs R34, R35, R42.
- **Every state is bounded.** `Machine.work` requires `within`; `Machine.wait` requires `within` and declares its accepted signals. A signal sent while no state waits for it is dropped. Governs R35, R39.
- **Services run only inside a machine.** A service is declared with `Machine.Service<Self, Shape>()('id')`, and `X.layer(live)` supplies its implementation. `X.calls.method(args)` returns an opaque call, not an Effect, and `run` must return exactly one, so a service method cannot run outside a machine. `signals` needs no service. Governs R35, R42.
- **`Machine.make` finishes a machine, and `Machine.run` takes only a finished machine.** `Machine.run(machine, { input, signals, layer })` returns an Effect with no error and no requirement left. Governs R34, R32.
- **Nothing is saved.** A process that dies loses the run. Snapshot restore (R9, R18), keyed writes (R10) and the remaining filename rules (R12 to R14) are deferred, not done and not dropped. Governs Deferred.
- **`RemoteObservation` is the real caller.** It runs on the machine in `trace-spec`; no example stands in for it. `trace-spec` moved to `systemfsoftware/testing`, so the port lands there after the first release and is not done until it does. Governs R41.
- **Existing consumers stay on npm.** A breaking release must not force edits across the workspace. Governs R32.

### Requirements

**Vendoring and package closure**

- R1. A fixed XState v6 beta revision is vendored as read-only source outside the workspace's lint and review coverage, updated only through the repository's vendoring mechanism.
- R2. Only `packages/effect-machine/src/internal/vendor-bridge.ts` imports the vendored runtime, and it re-exports nothing from it. Every other source file refuses each import form through `no-restricted-imports`.
- R3. The package lives in the dependency graph's `core` layer. Its declarations, API rollup and published dependency fields contain no vendored name, path or type.

**The machine**

- R34. `Machine.make({ outcomes, start, states })` builds the one value `Machine.run` accepts. Every state declares its tag and its `Machine.work` or `Machine.wait`; every transition target is a declared state or outcome. `Machine.work(State, { run, answer, within, decide, on })` runs outside work with a required deadline, decodes what came back with the `answer` schema, passes the decoded answer to the required `Workflow` decision named by `decide: { workflow, command }`, and names one handler in `on` for every decision tag, every failure tag, `Undecodable` and `TimedOut`. `Machine.wait(State, { signals, within, on })` waits for its declared signals or its required deadline and names one handler in `on` for every signal tag and `TimedOut`. A missing case does not compile, and a default case or open matcher does not lint.
- R35. A service is declared with `Machine.Service<Self, Shape>()('id')`; `X.calls.method(args)` returns an opaque call that only the machine can run, and `X.layer(live)` supplies the implementation. `Machine.work` takes `run`, `answer`, `within` and `on`, where `within` is required and `answer` is the schema that decodes what `run` returned. `Machine.wait` takes `signals`, `within` and `on`, where `within` is required. A signal sent while no state waits for it is dropped. No public member runs a service method outside a machine.
- R36. A state's work and deadline stop when the state exits, and a finished machine interrupts everything that is still running.
- R39. When a deadline and a work answer or signal race, the first to arrive is decided on and the other is cancelled or ignored. Interrupting the machine waits for its work to stop.
- R41. `RemoteObservation` in `trace-spec` (`systemfsoftware/testing`) runs on the machine as the real caller, with the same outcomes and read timing as the hand-written loop; no example stands in for it.

**Workflow**

- R15. `Workflow.make({ command, decision, error, decide })` works on its own and returns an object called with `.decide(command)`. It takes an ordinary command schema and reads no instrumentation metadata. The existing laws on decisions remain.

**Enforcement**

- R33. No lint rule for this package decides by a role in the filename. The workspace preset also turns off the three rules in `oxlint-plugin-effect-schema` that key on `*.schema.ts`, because that plugin is released from another repository. A decision is found by the `Workflow.make` call that takes it, and machine handlers by the `Machine.work` or `Machine.wait` call that declares them. The purity rule follows same-file helpers and lets a relative import only be constructed.
- R42. Lint refuses outside work and waiting outside a `Machine.Service` layer (`X.layer({ ... })`), direct `fetch` and timers there, `Effect.run*` anywhere, a cast or `any`, `Layer.Any` and `Layer.Layer<any>`, a default case or open matcher in a machine handler, a decision answer or `Machine.run` result that is thrown away, a `Machine.make` machine that never reaches `Machine.run`, and a `Workflow.make` decision that touches anything but its inputs or is not exhaustive.
- R19. Each illegal use that types refuse has a type test in `packages/effect-machine/test-types/` beside a legal use that compiles.
- R20. Runtime tests use the real vendored runtime.
- R24. The workspace uses TypeScript 7.1.2 and tstyche 8.0.0 on Node 24.11 or later.

**Existing consumers**

- R32. `trace-spec` runs `RemoteObservation` on `@systemfsoftware/effect-machine` and depends on it. `trace-spec`, `differential-spec` and the other consumers moved to `systemfsoftware/testing`, where they stay on the published versions until they adopt the new ones. In this repository, only `effect-machine` and the lint plugins and presets change.
- R43. `effect-machine` replaces `effect-cell-types`, so `packages/effect-cell-types/` is deleted and gets no further release. Deleting the source does not unpublish it: the versions already on npm stay installable, and consumers on `^12.2.7` keep working without a change.

### Deferred

Deferred means not done and not dropped.

- R9, R18 — Snapshot restore. Restoring a machine's state, context and timer deadlines from an encoded snapshot is deferred, as is running a pending read again in a restored machine.
- R10 — Keyed writes. Giving a write a stable key across process death, and declaring a read-only task explicitly, is deferred.
- R12 to R14 — The remaining filename rules, including deleting the three schema rules R33 turns off. Deleting architectural role suffixes and their enforcement, selecting decisions structurally instead of by filename, and landing evaluator changes separately from the package and the migrations they judge are deferred.

```mermaid
flowchart LR
  Work[Machine.Service work] --> Answer[answer schema]
  Answer --> Decide[Workflow decision]
  Decide --> On[on handlers]
  Signal[signal or deadline] --> On
  On --> Next[Next state or outcome]
  Next --> Work
```

### What Is Not Refused

- Whether a service or a state's work does what its type says.
- Whether a deadline is long enough for the work it bounds.
- Whether a handler picks the right next state for a fact, only that it picks one.
- Whether side effects in `start`, `within` or a handler are harmless when the program repeats them.
- Whether a signal source sends the expected signal, or sends it at the right time.
- Whether a caller of a `Workflow` decision handles its `Result` instead of ignoring it; a result that is read and not obeyed is not reported.
- A direct call to an ordinary service from a plain Effect that never uses a machine, and a business rule inside an ordinary service.
- A process that dies: nothing is saved, so the run is lost. A signal sent while no state waits is dropped.

### Acceptance Examples

- AE21. **A missing case does not compile.** A state omits a declared state or outcome, or its `Machine.work` or `Machine.wait` omits a handler for a decision tag, failure tag, `Undecodable`, `TimedOut` or signal tag. Covers R34, R19.
- AE22. **A state has no deadline.** A `Machine.work` or `Machine.wait` omits `within`; it does not compile. Covers R35, R19.
- AE23. **A race.** A deadline fires while a state's work is running or a signal arrives; the first fact is handled and the other is cancelled or ignored. Covers R39.
- AE24. **A signal sent while no state waits is dropped.** A signal emitted before the machine enters a waiting state reaches no handler and is not replayed. Covers R35.
- AE25. **A decision that is asked and ignored.** Code calls `settle.decide(…)` as a statement and then continues; lint refuses it. Covers R42.
- AE26. **A service or machine used outside its boundary.** Calling a `Machine.Service` method outside a machine, passing a single state or an unfinished machine to `Machine.run`, giving wrong input, missing a service or widening a machine requirement to `unknown` does not compile. Outside work or waiting outside a service layer, a direct `fetch`, a cast or `any`, `Layer.Any`, a default case in a handler, or a `Machine.make` result that never reaches `Machine.run` is refused by lint. Covers R35, R42.

## Planning Contract

### Implementation Units

- U1. **Pin the runtime and establish the package**
  - **Files:** `subtrees.toml`; `repos/xstate/`; `packages/effect-machine/package.json`; `packages/effect-machine/tsdown.config.ts`; `packages/effect-machine/src/internal/vendor-bridge.ts`.
- U2. **Decisions, services, work, wait and the machine**
  - **Depends on:** U1.
  - **Files:** `packages/effect-machine/src/Workflow.ts`; `src/Machine.ts`; `src/internal/vendor-bridge.ts`; `src/mod.ts`; `test-types/`.
- U3. **`RemoteObservation` as the real caller**
  - **Depends on:** U2.
  - **Repository:** `systemfsoftware/testing`, after this package's first release.
  - **Files:** `trace-spec`'s `src/RemoteObservation.ts`, `src/RemoteObservation.schema.ts` and `tests/`.
- U4. **Keep existing consumers on the published versions**
  - **Repository:** `systemfsoftware/testing`, whose packages install these packages from npm. Nothing changes here.
- U5. **Find decisions by the call that takes them, and refuse the ways around a machine**
  - **Depends on:** U2, U4.
  - **Files:** `packages/oxlint-plugin/make-boundary/`; `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/`; `packages/oxlint-plugin/oxlint-plugin-cell-architecture/`; `packages/oxlint-presets/oxlint-config-dmmf/`; `packages/oxlint-presets/oxlint-config-recommended/`; `.changeset/`.

### Verification Contract

```bash
pnpm --filter @systemfsoftware/effect-machine build
pnpm --filter @systemfsoftware/effect-machine typecheck
pnpm --filter @systemfsoftware/effect-machine test:types
pnpm --filter @systemfsoftware/effect-machine test
pnpm --filter @systemfsoftware/effect-machine lint
pnpm --filter @systemfsoftware/effect-machine attw
pnpm --filter @systemfsoftware/oxlint-plugin-dmmf-workflow test
pnpm --filter @systemfsoftware/oxlint-plugin-cell-architecture test
pnpm check:local
npm view @systemfsoftware/effect-cell-types@^12.2.7 version
```

`pnpm check:local` covers every workspace package: it builds, lints, typechecks and tests each one, and checks package layers and the gritlint conventions. No workspace package may still depend on `effect-cell-types` (R43); the install fails if one does.

CI's gritlint lane plants a service module in `packages/effect-machine/src/`, requires exactly one `cell-architecture/service-exports-no-layer` finding, removes it and requires a clean run. The probe used to live in the deleted package.

U3 is verified in `systemfsoftware/testing` with `trace-spec`'s own `typecheck` and `test`.

### Definition of Done

- Every active requirement above holds with a committed test, or is listed under What Is Not Refused.
- A missing state, outcome, handler case or deadline fails typecheck, and a service method called outside a machine or an unfinished machine given to `Machine.run` fails typecheck.
- `Machine.run` returns an Effect with no error and no requirement left, and a process that dies loses the run.
- In this repository, `packages/` changes only in `effect-machine`, the deleted `effect-cell-types`, and the lint plugins and presets (R32, R43).
- No vendored name, path or type reaches the package's declarations or manifest.
- Each publishable change carries its changeset.

### Scope Boundaries

- The package saves nothing between states. Persistence of run state, process-death tests and competing-writer handling are not wanted and are removed.
- Snapshot restore (R9, R18), keyed writes (R10), and the remaining filename rules (R12 to R14) are deferred, not done and not dropped.
- A durable outbox, transactions across machines, and converting serialized runs between versions are not provided.
- One-shot calculations and ordinary Effect programs are not required to use a machine.
- `effect-cell-types` is deleted here and stays on npm at 12.x.

### Sources

- `repos/xstate/packages/core/src/durable/index.ts` and its tests: position, effects and replay.
- `repos/xstate/packages/core/src/actors/async.ts`: child work and its abort signal.
- `trace-spec`'s `src/RemoteObservation.ts` in `systemfsoftware/testing`: the real caller on the machine and the hand-written loop that motivated the package.
- `docs/solutions/architecture-patterns/state-machines-orchestrate-time-not-every-workflow.md`.
