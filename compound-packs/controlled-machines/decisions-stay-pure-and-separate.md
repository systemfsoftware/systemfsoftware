---
title: A controlled machine separates raw reads, Schema decoding, pure decisions and effects
applies_when:
  - adding a Machine.read, Machine.mutate, Machine.notify, Machine.after or Machine.on entry
  - passing a Workflow.make decision to a machine
  - decoding input inside a task or deciding inside a read
tags: [machine, workflow, schema, purity, effects]
---

The machine path is raw Effect read -> Schema decode -> pure `Workflow.make` decision -> interpreted Effect mutation, notification or transition. A read task returns raw facts and bounded timing outcomes only. It never interprets domain payloads, chooses the settlement, calls a Workflow decision or performs a mutation.

`Workflow.make` decisions are synchronous total functions over decoded values and return `Result`. They perform no I/O, read no clock or randomness, build no layers and execute no Effects. Numeric comparisons and closed exhaustive matching are valid pure decision logic; no cyclomatic-complexity ceiling outlaws them.
