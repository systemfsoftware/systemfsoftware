---
"@systemfsoftware/effect-machine": minor
---

Add `Program`: a whole program in one value. `Program.make({ domain, api, uses }).doors(...)` puts a domain behind an `HttpApi` of Effect with the layers it asks for, and `Program.serve` starts it as `fetch`, `deliver` and `close`. A door is made of plain functions: which command a request is, and what each event and refusal replies. A program does not compile with an Effect in place of the domain, a part that is in no domain, a command or endpoint without a door, a refusal that no door answers, a missing layer, or a layer that nothing asks for.
