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

- **Objective:** Effect users can run a program that waits, races and writes to other systems, with one pure function deciding every step, and with no work lost or repeated under a new key when the process dies.
- **Means:** One owned package, `@systemfsoftware/effect-machine`, over a fixed vendored XState v6 beta. It also takes in the pure `Workflow` decision. Existing consumers keep the published `effect-cell-types` and lint preset from npm.
- **Product authority:** This plan covers `effect-machine`, which absorbs `effect-cell-types`, and the lint plugins and presets that enforce its rules.
- **Open blockers:** None.

---

## Product Contract

### Problem Frame

A multi-step operation assembles its own state, clocks, retries and recursion. `RemoteObservation` shows the result: a pure settlement decision sits inside a hand-written polling loop whose states and transitions are implicit. XState supplies child work, cancellation and a saved position, but its raw API lets a transition be written in many places and does not say when a step is saved.

The first design of this package kept a staged builder with one callback for each kind of transition. A review of real use found that a decision could be bypassed through those callbacks, that a write could run before its step was saved, and that the port of `RemoteObservation` grew longer. R34–R41 replace that design.

### Key Decisions

- **One decision function, not one callback for each transition.** Alternatives: the staged builder, or lint over its callbacks. A single function returning the next step leaves no second place to decide. Governs R34, R35.
- **Work is data.** `decide` returns commands that name declared ports, so a step can be saved whole before anything starts. Governs R35–R37.
- **XState supervises, and `decide` runs outside it.** XState's durable runtime holds the position and runs each command as a child. The decision runs in the typed Effect loop, so only encoded JSON crosses into XState and no type assertion is needed. Governs R2, R37.
- **The caller owns storage.** The package gives the conditional-save contract and an in-memory store, not a database. Governs R38.
- **A timer carries its absolute time.** XState records a timer's start only after effects run, which would restart it when the step is saved first. Governs R39.
- **Existing consumers stay on npm.** A breaking release must not force edits across the workspace. Governs R32.

### Requirements

**Vendoring and package closure**

- R1. A fixed XState v6 beta revision is vendored as read-only source outside the workspace's lint and review coverage, updated only through the repository's vendoring mechanism.
- R2. Only `packages/effect-machine/src/internal/vendor-bridge.ts` imports the vendored runtime, and it re-exports nothing from it. Every other source file refuses each import form through `no-restricted-imports`.
- R3. The package lives in the dependency graph's `core` layer. Its declarations, API rollup and published dependency fields contain no vendored name, path or type.

**The machine**

- R34. `Machine.run` takes one spec: `id`, `version`, `state`, `outcome`, `ports`, `events`, `start` and `decide`. `decide(state, fact, now)` receives every answer, timer and event, and returns the next state with its commands or an outcome. There is no other place to choose a step. A missing case does not compile, and a default case or open matcher does not lint.
- R35. A port is a read, a write or a timer, declared with schemas. A read accepts only services declared `Machine.ReadOnly`. A write's layer receives an opaque `IdempotencyKey` that callers cannot construct. No public member performs a port outside a machine.
- R36. A command that is running and asked for again keeps running, one that is not asked for again is interrupted, and a new one starts. A finished machine interrupts everything.
- R37. Each step is saved before any of its commands start. A run resumed after a crash repeats unanswered work, and a write gets the same key as before.
- R38. `Store.save` takes the expected revision and fails with `RevisionConflict` when another process saved first. The losing process starts none of that step's commands.
- R39. When a timer and a fact race, the first to arrive is decided on and the other is cancelled or ignored. A resumed timer keeps its original time. Interrupting the machine waits for its work to stop.
- R40. A saved step is refused with `CheckpointRefused` before any work starts when another version saved it, or when its state, outcome or commands do not decode. A finished run returns its saved outcome and does no work.
- R41. `examples/remote-observation.ts` is `RemoteObservation` on the machine, in no more code lines than the original, with the same answers at the same times.

**Workflow**

- R15. `Workflow.make({ command, decision, error, decide })` works on its own and returns an object called with `.decide(command)`. It takes an ordinary command schema and reads no instrumentation metadata. The existing laws on decisions remain.

**Enforcement**

- R33. No lint rule for this package decides by a role in the filename. A decision is found by the `Workflow.make` or `Machine.run` call that takes it. The purity rule follows same-file helpers and lets a relative import only be constructed.
- R42. Lint refuses outside work and waiting outside a layer, `Effect.run*`, a choice or a hidden service inside a port's layer, and a decision or machine whose answer is thrown away.
- R19. Each illegal use that types refuse has a type test in `packages/effect-machine/test-types/` beside a legal use that compiles.
- R20. Runtime tests use the real vendored runtime. One kills a real process with SIGKILL during a write and resumes it from files.
- R24. The workspace uses TypeScript 7.1.2 and tstyche 8.0.0 on Node 24.11 or later.

**Existing consumers**

- R32. Every other workspace package stays as it is on `main`. `trace-spec` and `differential-spec` depend on the published `@systemfsoftware/effect-cell-types` `^12.2.7`, and every package except `effect-machine` lints with the published `@systemfsoftware/oxlint-config-recommended` `^10.0.2`.

```mermaid
flowchart LR
  Fact[Answer, timer or event] --> Decide[decide]
  Decide --> Step[Next state and commands]
  Step --> Save[Store.save with expected revision]
  Save --> Start[Start new commands, stop dropped ones]
  Start --> Fact
  Save -- another process was first --> Conflict[RevisionConflict]
```

### What Is Not Refused

The `Should_NotSee` cases in `machine-escapes.test.ts` prove the first four.

- A service that is declared `ReadOnly` and writes anyway. Types and lint read the declaration, not the remote system.
- A write made by calling the user's own service from a plain Effect. No package can see that the call should have gone through the machine.
- A business rule inside an ordinary service. Only port layers are checked for choices.
- A `Workflow` answer that is read and not obeyed. A machine has no such gap, because the answer is the next step.
- An external system that ignores the idempotency key. It may do the work twice.
- An outside event that arrives while the process is down.

### Acceptance Examples

- AE21. **A crash during a write.** A process saves its step, starts a charge and is killed with SIGKILL. A new process runs the same id. The charge is sent again with the same key and the run finishes. Covers R37, R20.
- AE22. **Two writers.** Two processes load the same step. One saves the next step. The other gets `RevisionConflict` and starts nothing. Covers R38.
- AE23. **A race.** A deadline fires while a charge is running. The charge is interrupted, and the outcome is the deadline's. When the charge answers first, the deadline never reaches `decide`. Covers R39.
- AE24. **A resumed deadline.** A process dies ten seconds into a minute. The resumed run ends fifty seconds later, not sixty. Covers R39.
- AE25. **A decision that is asked and ignored.** Code calls `settle.decide(…)` as a statement and then charges anyway. Lint refuses it. Covers R42.
- AE26. **A write hidden in a read.** A read layer uses a service that can charge. It does not compile, and providing that service inside the read does not lint. Covers R35, R42.

## Planning Contract

### Implementation Units

- U1. **Pin the runtime and establish the package**
  - **Files:** `subtrees.toml`; `repos/xstate/`; `packages/effect-machine/package.json`; `packages/effect-machine/tsdown.config.ts`; `packages/effect-machine/src/internal/vendor-bridge.ts`.
- U2. **Decisions, ports and the machine**
  - **Depends on:** U1.
  - **Files:** `packages/effect-machine/src/Workflow.ts`; `src/Machine.ts`; `src/Port.ts`; `src/Store.ts`; `src/internal/runtime.ts`; `src/Machine.test.ts`; `test-types/`; `tests/process-death.test.ts`.
- U3. **`RemoteObservation` as the worked example**
  - **Depends on:** U2.
  - **Files:** `packages/effect-machine/examples/remote-observation.ts`; `packages/effect-machine/tests/remote-observation.trace.test.ts`.
- U4. **Keep existing consumers on the published versions**
  - **Files:** `package.json` of every package that lints with the workspace preset, except `effect-machine`; `pnpm-lock.yaml`.
- U5. **Find decisions by the call that takes them, and refuse the ways around a machine**
  - **Depends on:** U2, U4.
  - **Files:** `packages/oxlint-plugin/make-boundary/`; `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/`; `packages/oxlint-plugin/oxlint-plugin-cell-architecture/`; `packages/oxlint-presets/oxlint-config-dmmf/`; `.changeset/no-filename-rules.md`.

### Verification Contract

```bash
pnpm --filter @systemfsoftware/effect-machine build
pnpm --filter @systemfsoftware/effect-machine typecheck
pnpm --filter @systemfsoftware/effect-machine test:types
pnpm --filter @systemfsoftware/effect-machine test
pnpm --filter @systemfsoftware/effect-machine lint
pnpm --filter @systemfsoftware/effect-machine attw
pnpm --filter @systemfsoftware/oxlint-plugin-dmmf-workflow test
pnpm check:local
```

### Definition of Done

- Every requirement above holds with a committed test, or is listed under What Is Not Refused.
- Starting work before its step is saved makes the runtime tests fail.
- Outside `effect-machine`, `effect-cell-types` and the lint plugins and presets, `packages/` changes only in the npm dependency lines (R32).
- No vendored name, path or type reaches the package's declarations or manifest.
- Each publishable change carries its changeset.

### Scope Boundaries

- Replacing `RemoteObservation` inside `trace-spec` is separate work.
- A durable outbox, transactions across machines, and converting saved steps between versions are not provided.
- One-shot calculations and ordinary Effect programs are not required to use a machine.
- `effect-cell-types` is deleted here and stays on npm at 12.x.

### Sources

- `repos/xstate/packages/core/src/durable/index.ts` and its tests: position, effects and replay.
- `repos/xstate/packages/core/src/actors/async.ts`: child work and its abort signal.
- `packages/trace/trace-spec/src/RemoteObservation.ts`: the hand-written loop that motivates the package.
- `docs/solutions/architecture-patterns/state-machines-orchestrate-time-not-every-workflow.md`.
