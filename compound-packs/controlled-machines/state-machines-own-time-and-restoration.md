---
title: XState is used only when state, time, events or restoration are part of the workflow's contract
applies_when:
  - choosing between a plain Effect and a controlled state machine
  - adding polling, timers, external events or snapshot restoration to a workflow
  - wrapping a linear Effect program in an actor
tags: [xstate, effect, workflow, state-machine, timers, restoration]
---

Use `Machine.define` only for a workflow whose observable contract includes named states plus at least one of delayed or recurring time, competing external events, waits, interruption or snapshot restoration. Keep a one-shot or linear Effect as a plain Effect. Do not add an actor, machine state or event envelope merely to organize sequential service calls.

A controlled machine owns state transitions and scheduling. It does not replace Effect service types, Schema boundaries, structured concurrency or the application's composition root.
