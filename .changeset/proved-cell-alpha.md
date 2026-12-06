---
'@systemfsoftware/proved-cell': minor
---

New ALPHA package: boundary codecs for proved Bend cells and the `provedCell` workflow wrapper.

- `Boundary`: `U32`/`U64` schemas, `U64FromStamp` decode-encode pair that rebuilds a 64-bit stamp from `{hi, lo}` words exactly, including values above `Number.MAX_SAFE_INTEGER`, and refuses out-of-range words.
- `BendCodec`: `listFromBend` capped cons-list adapter (wire cons lists to arrays and back, refusing lists above `cap`), `stringFromBend` capped string adapter, and `bendResultFromWire`/`bendResultToWire` mapping between Bend-shaped results and `Result`.
- `provedCell(options)` wraps a proved core decision into a `Workflow.make` shell typed by `@systemfsoftware/effect-cell-types`; the command class declares its instrumentation brand, and decisions/errors are tagged schemas.
