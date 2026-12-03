---
"@systemfsoftware/vitest-config": minor
---

`defineConfig` now refuses an agent's out-of-scope test run outside CI: a block whose package has no change against `origin/main`, a block marked `tier: 'ci-only'`, and a change set it cannot read. CI runs are unchanged, and a config's own `globalSetup` entries still run after the guard. A new `agent-scope` command refuses a whole-repository gate for an agent run and lists the packages whose `test` script runs vitest without this package's `defineConfig`.
