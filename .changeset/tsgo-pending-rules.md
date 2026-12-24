---
"@systemfsoftware/oxlint-config-recommended": patch
---

Keeps `effecttsgo/prefer-effect-number` and `effecttsgo/no-static-layer-on-service` off, so upgrading `@effect/tsgo` does not turn them on before the code is ready for them.
