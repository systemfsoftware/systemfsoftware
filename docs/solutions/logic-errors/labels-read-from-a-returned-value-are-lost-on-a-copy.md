---
title: Labels read from a returned value are lost on a copy
date: 2026-12-24
category: logic-errors
module: effect-machine
problem_type: logic_error
component: tooling
symptoms:
  - "A decision returns a spread copy of a labelled instance: the span has the outcome tag and no labelled field"
  - "A decision declared with `Schema.declare` returns labelled events and none of their labels are recorded"
root_cause: wrong_api
resolution_type: code_fix
severity: medium
tags: [effect, schema, tracing, instrumentation]
---

# Labels read from a returned value are lost on a copy

## Problem: the wrong assumption

A value that type-checks as a class carries that class's static metadata.

It does not. TypeScript compares structure, so a plain object is assignable to a class type, while a static label map is reachable only through the prototype.

```typescript
const answer: Priced = { ...Priced.make({ qty: 1 }), qty: 2 } // compiles
answer.constructor === Object // no labels, and no error
```

## How to spot it

- Code that reaches metadata through `value.constructor`, `Object.getPrototypeOf(value)` or `instanceof`.
- A trace with `workflow.<name>.outcome` and none of the fields that outcome's class labels.
- The same shape one level up: a schema walker that accepts what it cannot see into. `Schema.declare`, `Schema.suspend` and a class rebuilt by `.annotate` or `.check` keep an AST with no reference back to the class, and accepting one is a silent gap.

## What would have caught it

A test whose answer is a copy of an instance rather than the instance. Every test built its answers with `.make`, so the prototype was always there. `∀q_CopiedAnswer_=Labelled` holds this now, and `∀s_UnreadableVariant_=Refused` and `∀s_UnreadableEvent_=Refused` hold the schemas that cannot be read.

## Solution: the invariant

Take metadata about a type from the declaration that names the type, and look the value up by its discriminant. `Workflow.make` reads the classes in `decision` and `error`; the recorder looks the outcome up by `_tag`.

- One map for each schema: a decision and an error may share a `_tag` and label different fields.
- Refuse two classes with one `_tag` in the same schema, because the lookup would pick one.
- Refuse what cannot be resolved to a class, labelled or not. Whether it has labels is what cannot be read.
- Follow a wrapper's inner schema only where the wrapper's runtime value is that inner value. `Schema.Option` exposes `value`, but its `_tag` is `Some` or `None`, never the wrapped class's.
