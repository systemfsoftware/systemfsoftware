# @systemfsoftware/oxlint-config-recommended@10.0.0

Follow the major release of the test-discipline plugin. The `e2e-tier-placement` rule is no longer part of the recommended preset, and every Gherkin Feature under `tests/` is an integration test named `*.integration.test.ts`.

The Effect presets set `ignoreEffectErrorsInTscExitCode` and `ignoreEffectWarningsInTscExitCode`, so Effect diagnostics still print in `tsc` output and editors but no longer fail the `tsc` exit code. Effect rules are enforced by Oxlint's `effecttsgo` rules, whose severities the Oxlint presets set; a typecheck no longer enforces a second, separately configured copy of them.
