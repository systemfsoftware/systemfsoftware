---
"@systemfsoftware/oxlint-plugin-test-discipline": major
"@systemfsoftware/oxlint-config-recommended": major
---

`no-test-file-in-src` now refuses a test under `src/` that is named for a lane (`integration`, `differential`, `trace`, `conformance`, `runner`, `e2e`) or whose runtime imports select the integration, differential, trace or conformance harness, whatever the file is called. Type-only harness imports still pass, and a plain `<stem>.test.ts` or `<stem>.test.tsx` with no lane word before `.test` stays allowed. Move a test that needs a real service or the built package to the application's or test package's `tests/` folder and drive the public surface; otherwise drop the lane word and keep it as a unit test.
