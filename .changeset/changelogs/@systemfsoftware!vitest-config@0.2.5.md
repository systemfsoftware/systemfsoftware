# @systemfsoftware/vitest-config@0.2.5

Agent-scope refusals no longer assume the consumer's package manager or task runner. `agent-scope refuse-gate <gate>` takes `--instead <command>` and quotes that command in its refusal; without it, the refusal names no command. A refusal for an unchanged package now says to change it first, rather than naming a `pnpm` command.

`defineConfig` now sets `silent: 'passed-only'` on an agent or CI run and the `agent` and `github-actions` reporters on a CI run, as `sharedConfig` already did. Before, a config built with `defineConfig` printed every passing test's console output. A `silent` or `reporters` the config sets itself is kept.
