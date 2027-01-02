---
"@systemfsoftware/effect-machine": minor
---

Add `Program`, a whole program in one value, and `Web`, its doors. `Program.make({ domain, runs })` puts a domain and machines that never end together. `Program.layer({ program, uses })` runs it as a process, under `Layer.launch` and `runMain`: it starts a machine again when it stops by a bug, delivers what is due, and listens when there are doors. `Web.open({ program, api })(doors)` puts an `HttpApi` of Effect in front of the domain, and `Web.serve({ program, uses })` gives `fetch`, `deliver` and `close` for a Worker or a Durable Object. A program does not compile with an Effect in place of a domain or a machine, a part that is in no domain, a machine that can end, a command or endpoint without a door, a refusal that no door answers, a missing layer, or a layer that nothing asks for.

`Machine.make` accepts `outcomes: []` for a machine that never ends.
