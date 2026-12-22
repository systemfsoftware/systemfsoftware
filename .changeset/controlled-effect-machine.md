---
"@systemfsoftware/effect-machine": minor
---

Adds the controlled Effect state-machine package: typed machine construction, pure transition decisions, Effect-backed read/mutate/notify work, service and scope closure, snapshot restoration and a controlled runner over the vendored XState beta runtime. `Machine.mutate` passes its computed `IdempotencyKey` as the second argument to `run`; scope disposal stops the actor and settles pending sends and final waiters.
