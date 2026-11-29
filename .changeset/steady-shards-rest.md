---
"@systemfsoftware/stryker-config": minor
---

`sharedConfig.mutate` is always `workflowMutate`: setting `STRYKER_SHARD=<index>/<count>` no longer narrows `mutate` to a slice of the files, and a malformed `STRYKER_SHARD` value no longer throws. A run that wants a slice runs one shard of a `stryker plan` instead: `stryker run --plan <plan.json> --shard <k>/<N>`.
