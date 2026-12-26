---
"@systemfsoftware/oxlint-config-dmmf": minor
"@systemfsoftware/oxlint-config-recommended": minor
---

`Data.TaggedError`, `Data.TaggedEnum` and plain types with a `_tag` are now accepted. The preset takes `@systemfsoftware/oxlint-plugin-effect-schema` 7, which has no `ban-data-taggederror` or `no-manual-tag-member`. The command, decision and error of `Workflow.make` are still schemas.
