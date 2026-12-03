---
title: A shared schema's kind is part of its contract, and S.declare is only for a host type no other kind can represent
applies_when:
  - declaring a schema with S.declare
  - changing an exported schema from a checked primitive to S.declare, from S.Struct to a class, or adding an S.decodeTo encoding to it
  - composing a schema into S.TemplateLiteral or S.TemplateLiteralParser
tags: [schema, ast-kind, declare, template-literal, contract]
---

Write a scalar value object as a checked primitive (`S.String`, `S.Number`, `S.BigInt` with `.check(...)`) and a record as a struct. Declare a schema with `S.declare` only for a host or runtime type that primitives, structs and unions cannot represent (a `URL`, a `Uint8Array`, a runtime handle), never to wrap a string, number or struct to change how it generates or encodes.

Treat the kind of a schema other modules compose on as part of its contract. Before changing it (a checked `String` to a declaration, a struct to a class, a primitive gaining an encoding), find every schema built on it. `S.TemplateLiteral` and `S.TemplateLiteralParser` accept only `String`, `Number`, `BigInt`, `Literal`, `Enum`, template literal and union parts without an encoding; they refuse a declaration or an encoded part when the module is constructed, and the types do not catch it.

```typescript
// WRONG: a string id turned into a declaration to speed up generation; every template literal built on it now throws
export const Ulid = S.declare(isUlid, { toCodecArbitrary: () => fastUlid, toCodecJson: () => S.String })
// RIGHT: a checked string; fast generation lives on the test side (keep-generation-out-of-production-schema-shape.md)
export const Ulid = S.String.check(S.isPattern(/^[0-9A-HJKMNP-TV-Z]{26}$/))
```
