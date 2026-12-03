---
title: A slow property is attributed to generation, rejection or contention only by evidence from the slow run, before anything changes
applies_when:
  - investigating a slow, flaky or timing-out property test
  - considering a cache, a longer timeout or fewer runs to make a property pass
  - a property filters drawn values or a workflow rejects or normalises decoded values
tags: [property-test, performance, diagnostics, filter, contention]
---

Attribute a slow property to generation only when a profile or timing breakdown of the slow run shows generation dominating its elapsed time, or the discard budget ran out (`SampleError`, `Exhausted`). A discard is a candidate rejected before an iteration, not a domain-invalid value the schema accepted. A discard count alone is not evidence, and budget exhaustion shows only that the discard budget was exceeded, not how much wall time rejection took. Attribute it to runner contention only with host evidence recorded for the slow run (load, PSI, CPU throttling); a fast isolated run does not prove contention.

When generation dominates, first check the schema: if it accepts a value an independent source forbids (a requirement, an external contract or a trust-boundary type, never the failing test, its arbitrary or a workflow guard), add that invariant (schema-modelling pack: invariants-live-in-the-schema.md). If the schema is already right, speed up generation on the test side (schema-modelling pack: keep-generation-out-of-production-schema-shape.md). Never raise a timeout, reduce runs, or add a cache or module state to make a property pass (effect-architecture pack: instance-state-lives-in-the-constructor.md).

A filter on drawn values is a precondition only when the assertion is specific to the selected values and another property covers the rest; keep it as a branch-focused property beside the general one. Any other filter claims the excluded values are invalid: without an independent source for that claim, remove it, draw the schema's whole domain, and assert the specified outcome for the excluded values. A slow branch-focused property, by the evidence above, constructs its branch instead of filtering for it (boundaries-and-collisions-are-constructed.md).

```typescript
// WRONG: filters out inverted ranges the schema accepts, with no source saying they are invalid
it.prop('allocates', { of: [Range] }, ([r]) => r.start <= r.end && allocates(r))
// RIGHT: the domain forbids them, so the schema says so and the draw constructs ordered ranges
const Range = S.Struct({ start: S.BigInt, end: S.BigInt }).check(
  S.makeFilter(({ start, end }) => start <= end, { message: 'start is not after end' }),
)
```
