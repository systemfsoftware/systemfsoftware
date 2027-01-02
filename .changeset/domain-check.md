---
'@systemfsoftware/effect-machine': minor
---

**`Check.run` looks for the sequence of commands that breaks your domain.** Give it the domain, the commands people send and the rules that must always hold. It plays thousands of sequences on the real code, with crashes, races, late deliveries and deadlines, and fails with the shortest one it found that breaks a rule. Without any rule it still finds code that throws, a state that does not fit its schema, and an event or refusal that you declared but that never happens.

It is a search, not a proof: passing means that no sequence it played broke a rule.
