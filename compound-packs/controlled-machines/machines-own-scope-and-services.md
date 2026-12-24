---
title: A machine is an Effect its caller owns, and its services run only inside it through Machine.Service layers
applies_when:
  - running a machine, or providing its services
  - declaring a service with Machine.Service, or writing its layer
  - interrupting a machine or deciding what lives in its layer
  - importing xstate or an @xstate package
tags: [machine, scope, layer, services]
---

Never import `xstate` or an `@xstate/*` package in any form, type-only and dynamic imports included. `@systemfsoftware/effect-machine` wraps it, and inside that package one module, `vendor-bridge.ts`, imports it.

`Machine.run(machine, { input, signals, layer })` returns an ordinary Effect whose result has no error and no requirement left: the layer supplies every service the machine needs, and `signals` is a stream that needs none. Interrupting it stops its work and its timers.

Declare a machine's services with `Machine.Service`. The class names its methods and `X.layer(live)` gives the implementation; `X.calls.method(args)` returns a call, not an Effect, so code outside a machine has nothing it can run. Pass that layer to `Machine.run`. A missing service is reported by the compiler and names the missing service.

Nothing is saved between states. A process that dies loses the run; do not rely on a later call to continue it.
