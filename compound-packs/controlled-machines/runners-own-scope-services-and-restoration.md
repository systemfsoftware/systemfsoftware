---
title: The controlled runner owns actor lifetime and closes services and Scope at the composition root
applies_when:
  - spawning, restoring or running a controlled machine
  - providing layers to a machine
  - restoring a native XState snapshot
  - disposing an actor or closing its Scope
tags: [machine, scope, layer, snapshot, restoration, services]
---

Use the controlled package's spawn, restore, run-until-final and run-main boundaries; never import native XState runtime constructors in application code. The actor and every timer belong to the owning Effect Scope. Closing that Scope stops the actor, cancels timers and settles pending callers; no later event can transition it.

Preserve every machine requirement in `R`. `runMain` takes a self-contained, non-erroring layer covering those requirements and owns `Effect.scoped`; it never accepts an erased, unknown or any service claim. Lower-level spawn, restore and run-until-final operations retain `R | Scope` so their caller can compose them.

Snapshots use XState's native codec inside the owned envelope. Restore validates the envelope and embedded machine identity and version before starting an actor. Schema codecs own payload conversion, not machine identity or version equality.
