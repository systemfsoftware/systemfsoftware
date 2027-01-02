---
"@systemfsoftware/effect-machine": minor
---

Add `PostgresStore` and `DurableObjectStore`: a domain that runs on `MemoryStore` runs on either with no change. `PostgresStore.layer` needs the `SqlClient` of `effect/sql`, and `PostgresStore.setUp` makes its tables. `DurableObjectStore.layer(ctx.storage)` makes its own tables and sets the object's alarm to the time the next command is due.
