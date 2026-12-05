# @systemfsoftware/oxlint-plugin-dmmf-workflow@8.1.3

The Effect presets set `ignoreEffectErrorsInTscExitCode` and `ignoreEffectWarningsInTscExitCode`, so Effect diagnostics still print in `tsc` output and editors but no longer fail the `tsc` exit code. Effect rules are enforced by Oxlint's `effecttsgo` rules, whose severities the Oxlint presets set; a typecheck no longer enforces a second, separately configured copy of them.
