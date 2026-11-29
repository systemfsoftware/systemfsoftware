---
"@systemfsoftware/stryker-config": minor
---

`sharedConfig.mutate` is always `workflowMutate`: setting `STRYKER_SHARD=<index>/<count>` no longer narrows `mutate` to a slice of the files, and a malformed `STRYKER_SHARD` value no longer throws. A run that wants a slice passes Stryker's own `--shard` flag instead.
