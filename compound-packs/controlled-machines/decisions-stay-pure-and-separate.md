---
title: One Workflow decision chooses every next step, and work layers only do the work and report facts
applies_when:
  - writing a state of a Machine.work or Machine.wait
  - declaring a service with Machine.Service, or writing its layer
  - decoding an answer or judging a fact inside a work layer or handler
  - calling an external system from a state's work
tags: [machine, workflow, schema, purity, decoding]
---

Give each part of a machine to its owner:

- **Decide.** A `Workflow` decision is the only place that chooses. `Machine.work` requires `decide: { workflow, command }`: the library decodes what came back with the declared `answer` schema and passes it to the `Workflow` decision. The state's `on` record names every decision tag, every failure tag, `Undecodable` and `TimedOut`, and each handler returns the next state or outcome. Do not leave a case to a default or open matcher.
- **Work.** `Machine.work` declares `run`, `answer` and `within`. `run` returns one service call, such as `Payments.calls.charge(order)`; `answer` is the Schema that decodes what came back; `within` is the required deadline. `Machine.wait` declares the signals the state accepts and its required deadline. A layer only does the work and reports a value; it does not choose the next state.
- **Service.** Outside work runs through a service declared with `Machine.Service`. `X.layer(live)` holds the implementation, and `X.calls.method(args)` names the call. A call is not an Effect, so only the machine can run it.
- **Facts.** A failure the program expects is a fact, so `on` handles it. Decode a payload with a schema, and never branch on what it says inside the layer.

A signal sent while no state waits for it is dropped; nothing is kept for a later state. Nothing is saved between states, so a process that dies loses the run.
