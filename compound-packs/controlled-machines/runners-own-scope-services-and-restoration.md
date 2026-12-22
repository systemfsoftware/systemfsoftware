---
title: A running machine belongs to its caller's Scope, keeps its services in its type, and resumes only from a snapshot that is checked first
applies_when:
  - spawning, running or restoring a machine
  - providing layers to a machine or running one at an application's entry point
  - storing or loading a machine's snapshot
  - importing xstate or an @xstate package
tags: [machine, scope, layer, snapshot, restoration, services]
---

Never import `xstate` or an `@xstate/*` package in any form, type-only and dynamic imports included. `@systemfsoftware/effect-machine` wraps it, and inside that package one module, `vendor-bridge.ts`, imports it.

Run a machine through one of its runners, chosen by who owns the lifetime:

- `Machine.runMain(machine, { input, layer })` when the machine is the whole program. It owns the Scope and takes one complete layer: no missing service, no construction error, no unmet input. Never widen or cast a layer to satisfy it.
- `Machine.runUntilFinal`, `Machine.spawn` and `Machine.restore` inside a larger program, a request handler's included. They leave the machine's services and `Scope` in the requirement type for that program's root to supply (pack: effect-architecture, services-are-provided-once-at-the-composition-root.md).

The actor and its timers live exactly as long as the Scope that spawned it. Never keep an actor past that Scope, and never add a stop method beside it.

`actor.snapshot` is an Effect; run it, store the value it returns whole, and hand it back to `Machine.restore` unedited. Restore refuses a snapshot whose machine id, version, state or context does not match the machine, before any actor starts. Raise the machine's `version` when a change makes stored snapshots unreadable, and convert older snapshots in an explicit step before restore, never inside a decode.

```typescript
// WRONG: the Scope closes as soon as spawn returns, so the actor is already stopped
const actor = yield * Effect.scoped(Machine.spawn(payment, input))
// RIGHT: main.ts
await Machine.runMain(payment, { input, layer: AppLive })
```
