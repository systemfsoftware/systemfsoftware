---
"@systemfsoftware/effect-machine": minor
---

Add `Domain`: lifecycles and processes joined into one bounded context, where every event is answered. `when` takes one entry for each event: the commands it causes, or `Domain.publish` for an event that other domains may hear. A sent command names its answer to every refusal it can get, and may be sent after a delay. These do not compile: an event nobody answers, a refusal nobody answers, a command of another domain, an answer to an event that never happens. A finished domain is a part like any other, so domains join into a bigger one that hears only what they publish. `Lifecycle` and `Process` values now carry the schemas of their commands and events, and the `Process` type takes its declared errors as a sixth parameter.
