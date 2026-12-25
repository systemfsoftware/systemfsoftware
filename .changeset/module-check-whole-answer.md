---
"@systemfsoftware/module-check": minor
---

The outcome of `yield* Workflow.decide(decision, command)` is read in full. An answer forced out, half read or whose typed errors are swallowed is refused as `[whole-answer]`. Whole reads with an exhaustive `Match`, lists iterated over every member, one-variant outcomes and decisions without errors pass. A `switch` on the tag is refused, because one that leaves a case out still compiles. An outcome returned or passed whole to a helper is accepted because the caller is not followed.
