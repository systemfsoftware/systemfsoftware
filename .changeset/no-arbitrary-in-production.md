---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": major
---

The plugin now ships `no-arbitrary-in-production`, enabled in `configs.recommended`: production source may not carry a `toCodecArbitrary` or `toArbitrary` schema annotation, nor import or use `effect/Arbitrary`, `Schema.toArbitrary`, `fast-check` or `effect/testing/FastCheck`. Test files, `__tests__`, `__fixtures__`, `test-types` and in-source `import.meta.vitest` blocks are out of scope, and a package whose own purpose is generating values turns the rule off in its own config. Each message names the replacement: a schema check with a real limit, a property's `matchingFields`, `arbitrary: { size }`, or decoding the raw value before the decision.
