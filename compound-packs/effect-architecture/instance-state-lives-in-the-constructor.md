---
title: Mutable state belongs to a Layer-built service, never to a module
applies_when:
  - adding a counter, registry, client, pool, formatter or lookup table built at runtime
  - declaring a module-level let, Map, Set, WeakMap, array, client or class instance
  - carrying the current request or user into a callback
  - choosing how a service represents the state it owns
tags: [state, module-scope, layer, request-context]
---

Make each stateful capability a `Context.Service` whose Layer builds the state and which the composition root provides once. A value built and dropped inside one call is not state.

A module-level `const` may hold only what never changes after the module loads:

- a primitive, or a pure function that captures nothing mutable
- an `Object.freeze`d object or array whose contents are also immutable; a `Map`, `Set`, `WeakMap` or `WeakSet` never qualifies, frozen or not
- a description: a Schema, a Layer, a service key, a `Workflow.make` decision, a finalized machine, or an Atom (`Atom.make`, `Atom.map`, `Atom.family`), whose values live in the registry the UI provides

Everything else at module level is state: `let`, `var`, a collection, a `Ref`, a client, a class instance, a running actor, or a function that changes a value it captured.

Choose the representation by what the service owns:

- A workflow that meets the test in state-machines-own-time-and-signals.md (pack: controlled-machines): a machine. The service runs the machine with `Machine.run` per caller; never one shared run for every caller.
- A value that others subscribe to: `@systemfsoftware/xstate-store`. It is not on npm; a repository consumes it through a `github:systemfsoftware/xstate` flake input exposed as a pnpm `file:` catalog entry. It is a store, separate from the `xstate` packages that only `effect-machine` may import.
- Any other value that changes: a `Ref`.
- A lookup table: a `Map` filled while the Layer builds and never changed afterwards.

Pass a request-scoped value (the current user, a request id) as a parameter between functions this repository owns. Never store it in a shared service.

Two things may be mutable at module level, and nothing else. One is the runtime of an entry module the host calls per request (a-host-invoked-root-holds-one-runtime.md). The other is an `AsyncLocalStorage` that carries request context into a callback a third party calls, when that callback's signature has no place for the value; a comment above it names the package, version and signature that leave no place. A function this repository owns never qualifies.

```typescript
// WRONG: shared by every caller in the process
const formats = new Map<string, Intl.DateTimeFormat>()
// RIGHT: each built service owns its table
const layer = Layer.effect(ZoneFormatters)(Effect.sync(() => {
  const formats = new Map([['UTC', new Intl.DateTimeFormat('en', { timeZone: 'UTC' })]])
  return ZoneFormatters.of({ format: (zone, instant) => formats.get(zone)?.format(instant) })
}))
```
