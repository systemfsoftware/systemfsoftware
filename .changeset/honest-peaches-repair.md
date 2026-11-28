---
"@systemfsoftware/oxlint-plugin-effect-platform": minor
---

New rule `node-runtime-needs-engines` reports code that reaches the Node runtime directly (a Node builtin import, a Node global such as `process` or `Buffer`, a static `globalThis` or `Reflect.get` key naming one, or `import.meta.dirname`/`filename`/`resolve`) in a package whose nearest `package.json` declares no `engines.node`, and reports an `engines.node` that is not `^M.m.p` or `>=M.m.p` clauses joined by `||`. Test files are exempt except in a private package. The plugin's own recommended preset does not enable it.
