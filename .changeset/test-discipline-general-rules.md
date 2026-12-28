---
"@systemfsoftware/oxlint-plugin-test-discipline": minor
---

Add five opt-in rules: `unit-test-home`, `unit-test-no-io`, `properties-only-for-workflows`, `no-product-fakes` and `workerd-feature-live`. They are registered on the plugin but are not enabled in `configs.recommended`; consumers enable them explicitly. `unit-test-no-io` takes an `extraIoModules` option for additional packages that perform I/O in the repository that enables it.
