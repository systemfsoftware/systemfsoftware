---
"@systemfsoftware/tsconfig": minor
---

`@systemfsoftware/tsconfig/no-node` is a new opt-in compiler preset. It sets `types: []` and declares Node globals and builtin modules with the Effect replacement in the diagnostic, so `process.getBuiltinModule`, `globalThis.process.getBuiltinModule`, `require('node:...')`, and common named or default imports from Node modules fail with the fix in the error text. Do not combine it with Node's types (`@systemfsoftware/tsconfig/node` or `types: ["node"]`).
