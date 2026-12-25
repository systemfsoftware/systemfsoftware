---
"@systemfsoftware/module-check": minor
---

Third rule: the outcome of `yield* Workflow.decide(decision, command)` is read in full. An answer forced out, half read or whose typed errors are swallowed is refused as `[whole-answer]`. Whole reads with an exhaustive `Match` or a no-default `_tag` switch, lists iterated over every member, one-variant outcomes and errorless effects pass. An outcome returned or passed whole to a helper is accepted because the caller is not followed.
