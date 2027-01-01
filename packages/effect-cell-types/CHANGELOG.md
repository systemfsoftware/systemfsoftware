# @systemfsoftware/effect-cell-types

## 12.3.1

### Patch Changes

- Rebuilt with updated development dependencies.

- Rebuilt with updated development dependencies.

## 12.3.0

### Minor Changes

- Add a metrics-only tracing mode to named and writer cells; full remains the default and metrics-only suppresses spans and cell-owned span annotations while preserving the duration histogram and ambient trace context. Export `NamedCellTracing` and make `NamedCellOptions.boundaries` optional, defaulting to `DEFAULT_DURATION_BOUNDARIES`.

### Patch Changes

- Refreshes dependency versions: Effect 4.2.2 and the `@effect` platform and OpenTelemetry packages 4.2. No published API changes.

- Resolves `@systemfsoftware/effect-schema-vite` from npm at `^3.1.13` instead of the workspace link. The packed API is unchanged.

- Uses @systemfsoftware/effect-schema-vite 3.1.14 for schema-law testing. The public API is unchanged.

- Resolve the moved testing libraries from their published packages in `systemfsoftware/testing`. No API change.
