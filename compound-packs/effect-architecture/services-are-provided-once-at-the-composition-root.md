---
title: Layers are built and provided once at the application's composition root, never inside a workflow, machine task or handler
applies_when:
  - providing a service to an Effect program, a workflow, a controlled machine or a route or request handler
  - calling Effect.provide or Layer.build away from the composition root
  - wiring an application's services at its entry point
tags: [service, layer, composition-root, provide]
---

Build the application's layers and supply them once, in the composition root: `Effect.provide` on the whole program, `Layer.build` under the root Scope, or the complete layer passed to `Machine.runMain`.

Never provision a Layer inside a Workflow decision, a machine task, action or rejection handler, a service constructor, or a route or request handler body. A service an Effect program or machine needs stays in its `R` channel for the root to supply. Hidden provisioning erases that requirement, scatters wiring and reopens scoped resources on every call. Tests supply services through the testing and configuration packs' rules.

```typescript
// WRONG: provisioning hidden inside a request handler
placeOrder(request).pipe(Effect.provide(PostgresLedger.layer({ schema: 'billing' })))

// RIGHT: the program retains Ledger in R; the composition root supplies it once
const program = placeOrder(request).pipe(Effect.provide(LedgerLive))
```
