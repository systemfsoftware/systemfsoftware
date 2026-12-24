---
title: A live instance is a value released by the Scope that acquired it, never a service and never something the caller must close
applies_when:
  - acquiring a connection, open file, transaction, process, container or VM
  - giving a caller a resource that has to be stopped, closed or released
  - Scope appears in a requirement type and a change wants it gone
tags: [scope, lifecycle, finalizer, resource]
---

Acquire a live instance (a connection, open file, transaction, process, container or VM) with `Effect.acquireRelease` and return it as a value. Never declare its type as a `Context.Service`: a service key holds one value, so a program could not hold two instances, such as a primary and a replica connection. The factory, client or pool that makes instances is the service.

Never return a `close`, `stop`, `release` or `dispose` operation for the caller to remember; a failure or interruption before the call leaks the resource.

Leave `Scope` in the requirement type and let the code that uses the instance close it. Wrap an acquisition in `Effect.scoped` only when the instance, and everything that holds it, is used and dropped inside that call.

```typescript
// WRONG: the caller must remember to stop it
const start = (spec: Spec) => Effect.map(boot(spec), (vm) => ({ vm, stop: () => shutdown(vm) }))
// WRONG: released before anyone can use it
const start = (spec: Spec) => Effect.scoped(Effect.acquireRelease(boot(spec), shutdown))
// RIGHT
const start = (spec: Spec) => Effect.acquireRelease(boot(spec), shutdown)
```
