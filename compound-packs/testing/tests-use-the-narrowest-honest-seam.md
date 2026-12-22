---
title: A test uses the narrowest seam that observes the behaviour, and nothing is exported for a test
applies_when:
  - choosing between a test through a package's public entry and a test of one internal module
  - a test needs a module the package's public entries do not expose
  - adding an imports map, a subpath or an export so a test can reach a module
  - deciding where a property, an adapter's contract suite or a Feature lives
tags: [testing, exports, public-api, unit-test, seam]
---

Pick the seam from what the test claims:

- **What a consumer gets** (a Feature, a package's contract, a shipped artifact): the entry or executable the consumer uses.
- **What a pure decision or algorithm computes:** that module directly, by a relative import from a test in the same package, whether or not the package exports it.
- **What an adapter does at its boundary:** the adapter, through the port its callers use (`adapters-run-against-real-local-resources.md`).

The seam is honest when the code under test is the code that ships. A test that rebuilds the wiring, or replaces one of our own modules, is testing its own copy.

Never add an export, a subpath or an imports map so a test can reach a module (`package-surface` pack: `subpaths-serve-consumers.md`). Never publish a test helper.

Keep a test of an internal module in the package that owns it, in a test file or an in-source `import.meta.vitest` block. Use a test file when another workspace package imports the module as source, and define `import.meta.vitest` as `undefined` in every build that bundles an in-source block.

```typescript
// WRONG: a subpath opened so a test can reach an internal module
import { decideAdmission } from 'orders/internal/admission'
// RIGHT: a property of a pure decision, in the package that owns it
import { decideAdmission } from '../admission.js'
// RIGHT: what a consumer of the package gets
import { Orders } from 'orders'
```
