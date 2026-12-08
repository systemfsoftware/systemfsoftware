---
title: Weigh every new wrapper, validator, audit table, hop or test-only schema against the failure it prevents
applies_when:
  - adding a wrapper, validator, audit table, hop or test-only schema
  - proposing a runtime check for a constraint a library primitive or a type already holds
  - reviewing a change that puts a component between a caller and a primitive
  - deciding whether a new component earns its maintenance cost
tags: [planning, machinery, primitives, types]
---

Weigh every new wrapper, validator, audit table, hop or test-only schema against the failure it prevents. When a
library primitive, compile-time type or deletion already prevents it, drop the component. Never replace a library
primitive or compile-time constraint with a hand-rolled runtime check.
