# @systemfsoftware/tsconfig@2.2.0

The Effect presets list every rule `@effect/tsgo` 0.70 ships. A rule missing from a preset fell back to its upstream default, and `unstableApiUsage` defaulted to `warning`, which fails the `effect-tsgo` exit code on every use of an Effect 4 platform module. The rules that default to warning or error are now `error`, and suggestion-level hints are `off`. `allowedUnstableApis` names the Effect 4 platform subtrees, so `unstableApiUsage` fails only on unstable APIs outside them.

`effect.json` sets `globalJsonInEffect` to `error` in place of `preferSchemaOverJson`, which `@effect/tsgo` deprecated in favour of `globalJsonInEffect` and `globalJson`. The rename merged after 2.1.0 without a release, so 2.1.0 still ships the deprecated name, and `effect-tsgo --tsrs-lint` reports it as a tsconfig error in every consumer. Consumers keep the same rule coverage under its current name.
