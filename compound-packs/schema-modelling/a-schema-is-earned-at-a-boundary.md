---
title: A schema is declared only for a value something decodes, encodes or validates; every other type is a plain type or Data
applies_when:
  - declaring a command, outcome, error, state or settings type
  - choosing between Schema.TaggedError and Data.TaggedError, or Schema.Union and Data.TaggedEnum
  - reviewing a schema that nothing decodes
tags: [schema, data, tagged-enum, tagged-error, boundary]
---

Declare a schema when code decodes, encodes, validates or converts the value at a runtime boundary: a wire message, a stored row, a config value, a JSON or OpenAPI document, the `answer` of `Machine.work`. A schema exported for another package to decode with counts. A generator a test draws from does not, on its own.

Write every other type without a schema: an interface or type alias for one record, `Data.TaggedEnum` for a choice of variants, `Data.TaggedError` for an error. The commands, outcomes and errors of a `Workflow.make` decision are plain types. An error is a `Schema.TaggedError` only when it crosses a wire or is stored.

When a value already has a schema, take its type from it (`typeof Order.Type`); never write the type a second time.

```typescript
// WRONG: nothing ever decodes a reservation
class Reserved extends S.TaggedClass<Reserved>()('Reserved', { quantity: S.Int }) {}
class SoldOut extends S.TaggedClass<SoldOut>()('SoldOut', {}) {}
const Reservation = S.Union([Reserved, SoldOut])
// RIGHT
type Reservation = Data.TaggedEnum<{ Reserved: { readonly quantity: number }; SoldOut: {} }>
const { Reserved, SoldOut } = Data.taggedEnum<Reservation>()
```
