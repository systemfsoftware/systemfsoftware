---
"@systemfsoftware/oxlint-config-dmmf": minor
"@systemfsoftware/oxlint-config-recommended": minor
---

The presets accept `Data.TaggedError`, `Data.TaggedEnum` and plain types with a `_tag`. `ban-data-taggederror`, `no-manual-tag-member` and `effecttsgo/prefer-schema-tagged-error` are off: whether a value earns a schema depends on where it goes, which no syntax rule can see.
