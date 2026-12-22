---
title: A machine is an Effect that its caller owns, keeps its services in its type, and saves each step through a conditional store
applies_when:
  - running a machine, or providing its ports and services
  - implementing the Store a machine saves its steps in
  - changing the state, outcome or ports of a machine that has saved steps
  - importing xstate or an @xstate package
tags: [machine, scope, layer, store, restoration, services]
---

Never import `xstate` or an `@xstate/*` package in any form, type-only and dynamic imports included. `@systemfsoftware/effect-machine` wraps it, and inside that package one module, `vendor-bridge.ts`, imports it.

`Machine.run` returns an ordinary Effect. Its ports, its services and its `Store` stay in the requirement type for the program's root to supply (pack: effect-architecture, services-are-provided-once-at-the-composition-root.md). Interrupting it stops its work and its timers.

Give the machine an `id` that names the business operation, such as `pay/order-7`, so a retry of that operation finds the saved step. Never use a random id.

A `Store`'s `save` checks the expected revision and writes in one atomic statement, and answers `RevisionConflict` when another process was first. Never load, compare and then write.

Raise `version` when `state`, `outcome` or `ports` change shape. A step saved by another version is refused before any work starts.

```typescript
// WRONG: two processes can both pass the check
const save = (step, expected) =>
  Effect.flatMap(load(step.id), (saved) => revisionOf(saved) === expected ? write(step) : Effect.fail(conflict))
// RIGHT: the database decides
const save = (step, expected) => sql`update steps set … where id = ${step.id} and revision = ${expected}`
```
