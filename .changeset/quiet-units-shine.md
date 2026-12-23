---
"@systemfsoftware/oxlint-plugin-test-discipline": major
---

Lift the unit-test ban and remove the property-only and workflow-only restrictions. Delete `no-test-file-in-src`, `in-source-test-prop-only`, `property-file-purity`, `src-property-test-cell`, `workflow-property-subject`, and `test-file-outside-tests-dir`. Keep `in-source-test-targets-private` and `no-io-module-in-source-test`: an in-source `import.meta.vitest` block must sit at module level and exercise the module's own code — a private helper, or an exported operation named in the `it.prop` `subject` slot — and never appears in a module whose own code calls an I/O binding. Plain unit tests, in-source examples, and property tests outside workflow modules are legal. A test outside `src/` whose imports select no named lane, or only the property lane, has no suffix requirement. Remove any deleted rule name from your oxlint configuration.
