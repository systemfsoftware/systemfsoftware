---
title: A production schema's shape is set by its domain, never by property-test speed; generation hints it carries are ones the derivation reads
applies_when:
  - a property test is slow because generating a schema's values is slow
  - considering S.declare, toCodecArbitrary or a schema rewrite to speed up a property test
  - adding an arbitraryConstraint to an S.makeFilter or S.makeFilterGroup
  - adding an S.isPattern to a schema that property tests or generated laws draw from
tags: [schema, arbitrary, generation, fast-check, regex, performance]
---

Never change a production schema's kind or validation to make a property test faster. When a correct schema is slow to generate, speed it up on the test side: a generator in `of` that builds values across the schema's whole valid domain (no fixed pool, no narrowed alphabet or length) and passes each one through the production schema. Such a generator narrows nothing, so it is not a test-local refinement (invariants-live-in-the-schema.md).

Give a range in an `arbitraryConstraint` (minimum, maximum, exclusiveMinimum, exclusiveMaximum) its type's order: `Order.Number`, `Order.BigInt` or `BigDecimal.Order`. The derivation applies a range only when the constraint carries an order.

Write a pattern that property tests or generated laws draw from with syntax the derivation compiles: no `i`, `m` or `v` flag, no lookahead or lookbehind, no `\b` or `\B` outside a character class, no `\p`, `\P` or `\k` escape, no numeric backreference. Any other pattern is applied only as a filter after generation.

```typescript
// WRONG: no order, so the range is ignored; the i flag makes the pattern a filter only
S.makeFilter<number>(isWithinTimeout, { arbitraryConstraint: { minimum: 0, maximum: 60_000 } })
S.String.check(S.isPattern(/^[a-z]+$/i))
// RIGHT
S.makeFilter<number>(isWithinTimeout, { arbitraryConstraint: { order: Order.Number, minimum: 0, maximum: 60_000 } })
S.String.check(S.isPattern(/^[A-Za-z]+$/))
```
