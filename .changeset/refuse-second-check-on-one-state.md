---
"@systemfsoftware/oxlint-plugin-test-discipline": major
"@systemfsoftware/oxlint-config-recommended": major
---

`one-check-per-state` joins `configs.recommended` at `error`: in tests from `@systemfsoftware/vitest` it refuses a second yielded check in one statement list without a non-check yield between them. It also refuses a check inside a loop body or `forEach`/`map` callback with no non-check yield in that body, and the message points to one combined assertion or `it.each`. Tests from other runners and property or removed lanes stay untouched.
