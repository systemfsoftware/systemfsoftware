---
title: State machines orchestrate time, not every workflow
date: 2026-12-21
category: architecture-patterns
module: effect-machine
problem_type: architecture_pattern
component: tooling
severity: high
applies_when:
  - choosing between an ordinary Effect pipeline and a state machine
  - introducing XState into an existing pure-core and imperative-shell design
  - evaluating a compiler, actor wrapper or recovery protocol around workflow decisions
  - migrating a hand-written polling or waiting loop
tags:
  - xstate
  - effect-ts
  - functional-core
  - imperative-shell
  - workflow-orchestration
  - brownfield-migration
---

# State machines orchestrate time, not every workflow

## Context

The wrong assumption was that adopting XState required a new workflow compiler, emitted manifests, a stronger Sandwich typestate and a custom actor recovery protocol. XState appeared only inside that added machinery; it never became the workflow's transition authority.

The design added a second orchestration system around workflows that needed either a plain Effect pipeline or native state-machine mechanics. A linear invoice calculation exposes the mistake: loading data, running a pure calculation and charging a gateway has no independent timer, external event or wait for a signal that would justify a machine.

## Guidance

Choose the smallest execution model that represents the workflow's actual behavior:

- **One-shot interaction:** use an ordinary Effect shell around a pure decision. Read, decode, decide and write needs no machine.
- **Stateful interaction over time:** use a controlled machine when timers, deadlines, waits, external events or cancellation are part of the domain behavior. The controlled machine in `@systemfsoftware/effect-machine` runs through `Machine.make` and `Machine.run`, requires a deadline on every `Machine.work` and `Machine.wait` state, and saves nothing: a process that dies loses the run.
- **Pure domain choice:** keep it as a synchronous function or narrowed `Workflow.make` decision regardless of the outer execution model.
- **Controlled adoption:** a thin package may add missing type and boundary invariants, but it must not duplicate XState's statechart, transition or timer runtime.

A migration should delete the hand-written orchestration it replaces. A new compiler, manifest, generated-source pipeline, actor recovery protocol or compatibility framework is a warning that the integration is building a second runtime instead of adopting the first one.

The early rejection test is a trace of one representative execution. Name each timer, deadline, external event and cancellation boundary. If there are none, use an ordinary Effect. If they exist, sketch the same execution with native XState states and transitions first; any additional compiler, state interpreter or recovery protocol must then justify why XState cannot express it.

## Why This Matters

The added direction made the architecture harder to adopt while leaving the original limitation intact: multi-step behavior still lacked one explicit state and transition authority. It also multiplied the surfaces an agent had to satisfy—compiler output, manifests, typestate, actor glue and recovery state—without making the consumer's workflow clearer.

The impure → pure → impure boundary does not imply a state machine. Ordinary Effects already sequence I/O and pure functions. XState earns its dependency only when the process has behavior that remains meaningful across time, such as waits, deadlines and competing events.

This distinction also prevents framework enforcement from being misattributed to functional-domain modeling. Sealed constructors, nominal brands and structural gates are repository enforcement choices. They are not prerequisites for a pure core, and they do not turn a linear calculation into a stateful process.

## When to Apply

- A hand-written loop owns polling intervals, retries, deadlines or a wait for a signal: consider a state machine.
- A workflow waits for a callback, approval or external event: consider a state machine.
- A function reads once, computes once and writes once: keep an ordinary Effect pipeline.
- A proposal adds a second workflow compiler, state interpreter or durable recovery model: reject the duplication and establish which runtime owns orchestration.
- A pure helper contains predicates, collection operations or exhaustive matching: do not use that alone as evidence that it needs an actor or compiler.

## Examples

**Ordinary Effect, appropriate:**

```text
load raw order -> decode -> calculate invoice -> charge gateway
```

This is one interaction with a pure calculation at its center. A machine adds no domain behavior.

**State machine, appropriate:**

```text
Polling -> Waiting -> Polling -> Settled
             |
             +-> Absent | Unfinished | Failed
```

`RemoteObservation` owns intervals, a quiet window, a deadline, mutable observation state and a wait for a signal. Its pure `settleRemoteRead` decision remains the settlement authority; the vendored XState runtime owns orchestration and nothing is saved between states.

**Integration smell:**

```text
consumer -> bespoke compiler -> generated manifest -> actor wrapper -> custom recovery protocol -> XState
```

**Controlled integration:**

```text
consumer -> thin invariant-owning boundary -> XState
                         |
                         +-> pure leaf decision
```

## Related

- `docs/solutions/architecture-patterns/constructor-rule-boundary.md` — constructors earn their place only when they express a proposition the author cannot already write.
