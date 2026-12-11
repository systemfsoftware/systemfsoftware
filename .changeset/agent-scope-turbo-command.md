---
"@systemfsoftware/vitest-config": patch
---

Agent-scope refusals no longer assume the consumer's package manager or task runner. `agent-scope refuse-gate <gate>` takes `--instead <command>` and quotes that command in its refusal; without it, the refusal names no command. A refusal for an unchanged package now says to change it first, rather than naming a `pnpm` command.
