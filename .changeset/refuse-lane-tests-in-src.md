---
"@systemfsoftware/oxlint-plugin-test-discipline": major
"@systemfsoftware/oxlint-config-recommended": major
---

`no-test-file-in-src` refuses a test in a package's source tree that is named for a lane (`integration`, `differential`, `trace`, `conformance`, `runner`, `e2e`) or whose runtime imports select an integration, differential, trace or conformance harness, whatever its filename. Type-only harness imports and plain unit tests with no lane word pass. Move a test needing a real service or the built package to the application's or test package's test folder and drive the public surface; otherwise drop the lane word.

`tracing-test-requires-trace-suite` now allows span wire names alone in a plain unit test inside the source tree or an in-source `import.meta.vitest` block, so a pure OTLP-batch function is testable without a Tracer. Runtime telemetry imports, trace-spec, building a Tracer and mocking a telemetry module stay refused; outside the source tree wire names still demand a trace suite.
