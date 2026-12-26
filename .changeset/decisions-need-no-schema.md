---
"@systemfsoftware/effect-machine": minor
---

`Workflow.make` takes types instead of schemas: `Workflow.make<Command, Outcome, Error>({ name, labels, decide })`. A decision decodes nothing, so its command, outcomes and errors are plain types, a `Data.TaggedEnum` or a `Data.TaggedError`; a value that already has a schema passes its type. The `command`, `decision` and `error` options are gone, and so are `Workflow.InstrumentationBrand` and the shared family symbol (`UnsharedTypeId`). Trace labels move from the classes into one `labels` option, checked against the fields and tags they name. `Workflow.make` no longer throws.
