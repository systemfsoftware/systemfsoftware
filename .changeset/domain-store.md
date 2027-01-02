---
"@systemfsoftware/effect-machine": minor
---

Add `Store` and `MemoryStore`: a domain that is saved and delivered. `Store.handle(domain)` saves the new state, the answer and the commands its events cause together or not at all, and gives a repeated id its first answer. `Store.deliver(domain)` runs one waiting command; a command that fails is tried again later and holds up no other, and after ten tries `Store.aside` lists it until `Store.retry`. What a save may change is written and proved in Bend: a waiting command is never lost, and none is answered twice. `Lifecycle.make` now needs `key`, which reads from a command which record it is for.
