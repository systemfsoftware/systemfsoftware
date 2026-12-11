---
"@systemfsoftware/vitest-config": patch
---

An agent-scope refusal now names `pnpm turbo run test --filter <package>` as the command to run instead, where it used to name `pnpm --filter <package> test`. The old command runs the package script directly and skips the task's turbo `dependsOn` builds, so the tests it reran could fail on missing build output.
