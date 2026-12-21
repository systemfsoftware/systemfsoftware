---
'@systemfsoftware/effect-process': minor
---

Introduce scoped Effect actors over durable XState processes, branded CAS snapshot storage, and intent-first recovery that reconciles or returns an explicit unknown outcome instead of repeating external work. Recovery refuses snapshots whose operation, schema, or machine identity differs from the request with a tagged `SnapshotMismatch` error.
