---
title: A schema class is declared only for a hand-written decision variant or a TaggedError and holds no methods, and every exported struct is branded
applies_when:
  - declaring a schema with Schema.Class, Schema.TaggedClass or Schema.TaggedError
  - adding a method, getter or static to a schema class
  - writing behaviour over a schema's data
  - exporting an S.Struct or S.TaggedStruct
tags: [schema, schema-class, module-functions, brand]
---

Declare a schema class in two cases only: a `Schema.TaggedClass` for each variant of a decision you write yourself for `Workflow.make`, because those variants share a family symbol, and a `Schema.TaggedError` for an error. A machine's decision needs no classes: `Transition.directiveSchema` builds it from the state schemas. Every other type, commands included, is `S.Struct`, `S.TaggedStruct` or a tagged union. Brand every exported struct (`.pipe(S.brand('<Name>'))`), so two records with the same fields are different types; the effect-tsgo `schemaClassMissingBrand` rule covers classes only, never structs.

A schema class defines no instance method, no static, and no getter other than a TaggedError's message.

Write an operation that would be a method (a value derived from one instance, a copy with a changed field) as an exported function in the module that declares the type; write a decision over the data as `Workflow.make`.

```typescript
// WRONG
export class Order extends S.TaggedClass<Order>()('Order', { qty: Quantity }) {
  withQty(qty: Quantity) {
    return Order.make({ ...this, qty })
  }
}
// RIGHT
export const Order = S.TaggedStruct('Order', { qty: Quantity }).pipe(S.brand('Order'))
export const withQty = (order: Order, qty: Quantity): Order => Order.make({ ...order, qty })
```
