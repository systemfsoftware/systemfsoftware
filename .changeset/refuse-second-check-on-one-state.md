---
"@systemfsoftware/oxlint-plugin-test-discipline": major
"@systemfsoftware/oxlint-config-recommended": major
---

Add `one-check-per-state` at `error` to `configs.recommended`. In a test imported from `@systemfsoftware/vitest` (or `test`), it refuses the second yielded check when no non-check step opened a new state between them, and refuses a check inside a loop or `forEach`/`map` callback. The message names the checks found and the combined `expect({ ... }).toEqual({ ... })` replacement, or `it.each` for several inputs. Only checks inside generator bodies of resolved `it`/`test` imports are judged: other runners, `it.prop`, `it.law` and removed lanes are left alone, and an unresolved runner stays silent. Rewrite piecemeal checks into one object assertion, add a non-check `step` between observations, or split repeated inputs into `it.each` rows.
