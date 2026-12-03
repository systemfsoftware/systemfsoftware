---
title: A codec has an honest inverse and passes its generated laws; a direction is forbidden only when no honest value exists for it
applies_when:
  - writing a Schema transformation, an S.decodeTo codec or a SchemaGetter.forbidden direction
  - a generated round-trip, encode-stability, determinism or recursion law fails
  - a diff stops exporting a schema, moves a schema file out of src/, adds a hand-written test beside a schema whose law fails, or replaces an encode with SchemaGetter.forbidden
tags: [schema, codec, generated-laws, one-way, forbidden]
---

Write the inverse of every transformation that keeps every distinction. One that only normalises (trims, folds case, folds a sentinel or a combination of nulls into one variant) encodes the canonical form. A value computed from other fields of the same value is an exported function of that value, not a stored field (schema-classes-hold-data-only.md).

Forbid a direction only when no honest value exists for it: the other direction maps inputs that mean different things to one value, so any inverse would assert a fact the value does not hold (a status string to a boolean, rows to a total), or the inverse cannot or must not be computed (a digest, a password hash). Judge only the fields the transformation reads; the same test applies to forbidding decode. Declare it with `SchemaGetter.forbidden(message)`; never throw, fail with another issue or return a placeholder. Never forbid a direction because nothing calls it.

Fix a failing round-trip, encode-stability, encode-determinism, decode-determinism or recursion law in the codec: a lossy encode, swapped decode and encode sides, a decoder that reads mutable state, or a composition whose Type and Encoded do not line up. Never silence it by forbidding a direction, un-exporting the schema, moving it out of the scanned `src/`, or adding a hand-written test in its place; narrowing the arbitrary or loosening the law is the testing pack's failing-tests-are-fixed-not-weakened.md.

Write a one-way transformation over the parsed value, and apply `Schema.fromJsonString` where JSON text is read. Generated laws do not check what a one-way codec maps each input to: prove the mapping with the port's contract cases for an adapter's codec (testing pack: adapters-run-against-real-local-resources.md), and with an example or a property of its own for a domain transformation.

```typescript
// WRONG: a rename, forbidden because nothing writes it back
export const Listing = ListingWire.pipe(S.decodeTo(ListingRow, {
  decode: SchemaGetter.transform((w) => ({ id: w.listing_id, title: w.listing_title })),
  encode: SchemaGetter.forbidden(() => 'a listing is read, never written'),
}))
// RIGHT: the rename has its inverse; a digest cannot be turned back into its content
export const Listing = ListingWire.pipe(S.decodeTo(ListingRow, {
  decode: SchemaGetter.transform((w) => ({ id: w.listing_id, title: w.listing_title })),
  encode: SchemaGetter.transform((r) => ({ listing_id: r.id, listing_title: r.title })),
}))
export const ContentDigest = S.String.pipe(S.decodeTo(Sha256Hex, {
  decode: digestOfContent,
  encode: SchemaGetter.forbidden(() => 'a digest cannot be turned back into its content'),
}))
```
