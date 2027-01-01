---
"@systemfsoftware/tsconfig": patch
---

The `effect.json` and `effect-entrypoint.json` presets list the nine rules `@effect/tsgo` 0.80 added, all `off`: `emptySchemaStructInTool`, `flatMapMapToZipWith`, `noStaticLayerOnService`, `optionMatchBooleanToPredicate`, `optionMatchToCombinator`, `preferEffectNumber`, `promiseAllInEffect`, `promiseRaceInEffect` and `sqlTaggedRowTypeToSqlSchema`. Each defaults to `suggestion` or `off` upstream.
