---
"@systemfsoftware/module-check": minor
---

The whole-answer rule reads a decision's outcomes and errors from its types: the type arguments of `Workflow.make<Command, Outcome, Error>`, or the `Result.Result<Outcome, Error>` that `decide` declares it returns. It follows type aliases, interfaces, unions, `Data.TaggedEnum` and tagged error classes, through imports.
