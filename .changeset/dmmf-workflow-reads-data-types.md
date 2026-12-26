---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": minor
---

The rules work with decisions written in plain types and `Data`. `make-command-schema` is removed, because a decision has no command schema. `make-body-purity` lets a decision call an imported constructor by its capitalised name (`Reserved({ … })`, `Stock.Reserved({ … })`) and use a tagged enum's `$match` and `$is`. `workflow-variant-constructed` reads the variants from the type arguments of `Workflow.make` as well as from the return annotation, and covers `Data.TaggedEnum` keys and object types with a literal `_tag`.
