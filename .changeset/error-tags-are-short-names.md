---
"@systemfsoftware/tsconfig": minor
---

The Effect presets no longer ask for a file path as the tag of a `Data.TaggedError`. `deterministicKeys` now checks service keys only, so an error is tagged with its own name (`Data.TaggedError('SoldOut')`), as a `Schema.TaggedError` already was.
