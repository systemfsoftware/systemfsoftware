---
"@systemfsoftware/tsconfig": minor
---

The Effect presets list every rule `@effect/tsgo` 0.70 ships. A rule missing from a preset fell back to its upstream default, and `unstableApiUsage` defaulted to `warning`, which fails the `effect-tsgo` exit code on every use of an Effect 4 platform module. The rules that default to warning or error are now `error`, and suggestion-level hints are `off`. `allowedUnstableApis` names the Effect 4 platform subtrees, so `unstableApiUsage` fails only on unstable APIs outside them. A test fails whenever `@effect/tsgo` ships a rule the presets do not list.
