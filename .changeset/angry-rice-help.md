---
"@systemfsoftware/oxlint-plugin-effect-platform": major
---

`no-die-on-service-option` reports an `Effect.serviceOption` read whose own `None` branch reaches a defect — `Effect.die`, `Effect.failCause(Cause.die(...))`, `throw`, `Option.getOrThrow`/`Option.getOrThrowWith`, or `Effect.orDie` over an `Effect.fromOption` of the read — and is enabled at `error` in the recommended preset. Optional reads that fall back, skip the work, or fail with a typed error keep passing. A consumer of the recommended preset must fix such reads in the change that takes this release: put the dependency back in the requirement type with `yield* Tag`, or handle absence with a fallback, a skip, or `Effect.fail`.
