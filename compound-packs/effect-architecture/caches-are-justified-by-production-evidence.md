---
title: A cache is added only when production evidence shows the uncached path misses a stated budget
applies_when:
  - adding a cache, a memo table, a read-through map or a stored computed result
  - making a slow test, build or request faster by remembering a result
  - reviewing a change that keeps results between calls
tags: [cache, memoization, performance, state]
---

A cache is storage filled on demand and reused across calls. A table built completely when its Layer is built, and never changed afterwards, is not a cache.

Add a cache only with all three: a stated production budget for latency, throughput or cost; production telemetry, or a load measurement that represents production, showing the uncached path misses it; and the same measurement showing the cached path meets it. A benchmark speedup, faster tests or faster CI is not evidence.

A justified cache belongs to the service that uses it and lives as long as that service's Scope, never in a module (instance-state-lives-in-the-constructor.md). For a slow property test, follow (pack: property-testing, slow-properties-are-diagnosed-before-they-change.md).
