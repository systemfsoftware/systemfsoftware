---
"@systemfsoftware/oxlint-plugin-test-discipline": minor
---

Add six opt-in rules: `unit-test-home`, `unit-test-no-io`, `properties-only-for-workflows`, `no-product-fakes`, `workerd-feature-live` and `no-integration-test-in-library`. They are registered on the plugin but are not enabled in `configs.recommended`; consumers enable them explicitly. `unit-test-no-io` takes an `extraIoModules` option for additional packages that perform I/O in the repository that enables it. `no-integration-test-in-library` requires an `applications` option listing the application folders relative to the working directory the linter runs in; a judged integration test outside them is refused. `workerd-feature-live` requires a `lane` option naming the folder that holds its lane.
