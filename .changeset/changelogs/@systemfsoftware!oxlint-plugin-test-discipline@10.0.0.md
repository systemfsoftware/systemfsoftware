# @systemfsoftware/oxlint-plugin-test-discipline@10.0.0

Remove the end-to-end lane and the `e2e-tier-placement` rule. A Gherkin Feature under `tests/` is an integration test whether or not its imports reach the repository's code, and it is named `*.integration.test.ts`. Rename any `*.e2e.ts` file to `*.integration.test.ts`: a `*.e2e.ts` file under `tests/` is no longer a test, and `tests-dir-helpers-in-fixtures` reports it. Remove any `e2e-tier-placement` entry from your oxlint configuration, since the rule no longer exists.

The Effect presets set `ignoreEffectErrorsInTscExitCode` and `ignoreEffectWarningsInTscExitCode`, so Effect diagnostics still print in `tsc` output and editors but no longer fail the `tsc` exit code. Effect rules are enforced by Oxlint's `effecttsgo` rules, whose severities the Oxlint presets set; a typecheck no longer enforces a second, separately configured copy of them.
