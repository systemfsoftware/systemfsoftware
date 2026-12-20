---
"@systemfsoftware/effect-cell-types": minor
---

Add a metrics-only tracing mode to named and writer cells; full remains the default and metrics-only suppresses spans and cell-owned span annotations while preserving the duration histogram and ambient trace context. Export `NamedCellTracing` and make `NamedCellOptions.boundaries` optional, defaulting to `DEFAULT_DURATION_BOUNDARIES`.
