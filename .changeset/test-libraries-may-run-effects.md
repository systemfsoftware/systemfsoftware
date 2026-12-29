---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": patch
"@systemfsoftware/oxlint-plugin-test-discipline": patch
"@systemfsoftware/oxlint-config-dmmf": patch
"@systemfsoftware/oxlint-config-recommended": patch
---

`work-belongs-to-ports` and `no-arbitrary-in-production` no longer report on files inside a `tests/` or `__fixtures__/` folder, and skip a package whose lint `settings` declare `role: 'test-library'` (a testing tool such as a simulation kernel, property engine or spec runner) or the existing `'vitest-runner'` under `'@systemfsoftware/oxlint-plugin-test-discipline'`. Both rules still report the same code in `src/` of a package with no declared testing role.
