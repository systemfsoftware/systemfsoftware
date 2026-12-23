---
"@systemfsoftware/oxlint-config-recommended": major
---

Follow the major release of `@systemfsoftware/oxlint-plugin-test-discipline`. The deleted placement and purity rules are no longer part of the recommended preset; `in-source-test-targets-private` and `no-io-module-in-source-test` remain at error, and `test-file-outside-tests-dir` is gone. Plain unit tests, in-source examples, and property tests outside workflow modules are legal; an in-source `import.meta.vitest` block may test only the module's own code and never sits in a module that calls an I/O binding.
