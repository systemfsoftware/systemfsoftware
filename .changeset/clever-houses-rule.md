---
"@systemfsoftware/vitest-config": patch
---

`defineConfig` now sets `silent: 'passed-only'` on an agent or CI run and the `agent` and `github-actions` reporters on a CI run, as `sharedConfig` already did. Before, a config built with `defineConfig` printed every passing test's console output. A `silent` or `reporters` the config sets itself is kept.
