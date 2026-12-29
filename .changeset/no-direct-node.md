---
"@systemfsoftware/oxlint-plugin-effect-platform": major
"@systemfsoftware/oxlint-config-recommended": major
---

The `@systemfsoftware/oxlint-plugin-effect-platform` plugin now exports a `no-direct-node` rule that refuses code reaching Node directly through a static import, re-export, dynamic import, `require`, or `process.getBuiltinModule` (including `globalThis.process`, aliases, destructuring, and computed properties), as well as the global `crypto` members `subtle`, `randomUUID`, and `getRandomValues` (directly, through `globalThis`, aliases, or destructuring), `@noble/hashes`, `crypto-js`, `js-sha256`, `hash.js`, and the `@std/{encoding,fs,path,streams}` modules. Every message names the exact Effect replacement, and a platform file is allowed only when its repo-relative path is listed in the rule's `platformFiles` option. The plugin no longer exports `noNodeBuiltinImports`.

The recommended preset enables `no-direct-node` on `src/` and `*.test.ts` files (fixtures excluded) and turns `effecttsgo/node-builtin-import` off because the plugin rule reports the same lines with the replacement. `nodeBuiltinAndServerStateImports` now carries the server-state ban only; use `serverStateImports` or keep `nodeBuiltinAndServerStateImports` when composing your own `no-restricted-imports` value.
