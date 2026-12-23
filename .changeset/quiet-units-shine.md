---
"@systemfsoftware/oxlint-plugin-test-discipline": major
---

Lift the unit-test ban and remove the property-only and workflow-only restrictions. Delete `no-test-file-in-src`, `in-source-test-prop-only`, `in-source-test-targets-private`, `no-io-module-in-source-test`, `property-file-purity`, `src-property-test-cell`, `workflow-property-subject`, and `test-file-outside-tests-dir`. Plain unit tests, in-source examples, and property tests outside workflow modules are legal. A test outside `src/` whose imports select no named lane, or only the property lane, has no suffix requirement. Remove any deleted rule name from your oxlint configuration.
