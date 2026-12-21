---
title: Tests use the narrowest seam that can observe the behavior, without changing production exports for tests
applies_when:
  - choosing between a public-entry behavior test and a focused unit or property test
  - a test needs a module the package's public entries do not expose
  - adding an imports map, a subpath or an export so a test can reach a module
  - deciding where an adapter, workflow or pure-module test lives
tags: [testing, exports, public-api, unit-test, integration-test]
---

Choose the seam from the behavior under test, not from a filename taxonomy:

- Consumer behavior, package contracts and shipped artifacts are tested through the same public entry or executable their consumers use.
- A focused pure decision, internal invariant or local algorithm may be tested directly through a relative import from its owning package. Coverage of an internal module never justifies publishing it.
- Adapter contract suites drive the real adapter through the port their caller uses. A third-party adapter shared by applications belongs in a consumer-imported library package, not in a test-only export.

Never add an export, imports map or test-only subpath solely to make a test reachable. Test helpers stay in test fixtures and are never published. Prefer colocated `src/**/__tests__/` or package `tests/` modules over in-source `import.meta.vitest` blocks; production modules do not carry test-runner branches or bundler definitions.

A platform boundary test uses the real platform resource under a scoped temporary location: real `node:fs` against a run-unique directory, real sockets on ephemeral loopback ports, and real child processes with scoped teardown. Never mock `node:fs`, another platform builtin, a network peer or a driver to simulate the boundary.

```typescript
// RIGHT: public consumer behavior
import { Orders } from 'orders'

// RIGHT: a focused property of an internal pure module
import { decideAdmission } from '../admission.js'

// WRONG: a simulated filesystem boundary
vi.mock('node:fs')
```
