---
"@systemfsoftware/effect-machine": minor
---

`Lifecycle.make` takes `errors` for each command: `errors: { Pour: [TankSealed], Seal: [TankSealed] }`. A command that stops giving one of its errors no longer compiles, even while another command still gives it. A command that is left out never refuses.
