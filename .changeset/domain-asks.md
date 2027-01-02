---
'@systemfsoftware/effect-machine': minor
---

**A command that nobody sends does not compile.** `Domain.make` takes `asks`, the commands that may come from outside. Every other command of its parts has to be sent by an event, so a forgotten refund or deadline is now a compile error: `"Refund is sent by nobody; send it, or add it to asks"`. `Store.handle` accepts only what may be asked, so nobody outside can send a command that only an event may cause.

`Check.run` no longer takes `asks`; it sends the ones of the domain. Each step it shows a rule now has `now`, so a rule can speak of a day, and `sends`, the commands it causes and when each is `due`.

**A pretend service can no longer hide a bug from the check.** Half the time `Check.run` gives a stage of a process another answer that its `needs` schema allows, instead of the one the test gives. A rule reads what a stage was told with `heard(stage)`. It also takes `examples`, commands to start from, and it looks harder for two commands that race. A facts schema may no longer need services to be encoded.
