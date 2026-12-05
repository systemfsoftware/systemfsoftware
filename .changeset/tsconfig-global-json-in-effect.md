---
"@systemfsoftware/tsconfig": minor
---

`effect.json` sets `globalJsonInEffect` to `error` in place of `preferSchemaOverJson`, which `@effect/tsgo` deprecated in favour of `globalJsonInEffect` and `globalJson`. The rename merged after 2.1.0 without a release, so 2.1.0 still ships the deprecated name, and `effect-tsgo --tsrs-lint` reports it as a tsconfig error in every consumer. Consumers keep the same rule coverage under its current name.
