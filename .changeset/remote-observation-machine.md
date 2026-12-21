---
"@systemfsoftware/trace-spec": patch
---

`RemoteObservation` now runs its polling, timing and restoration through a controlled state machine while keeping the published collector options, results and tagged errors unchanged.
