---
"@systemfsoftware/vitest": minor
---

A property that runs out of time now reports what the machine gave it while it drew: its thread's CPU time against the wall time, Linux CPU and memory pressure, and hypervisor steal. When those show the runner starved the property, the failure blames the runner and says not to rewrite the test; otherwise it gives each draw's CPU cost. `DrawClock` takes optional `gauges` (`MachineGauges`), exported from `@systemfsoftware/vitest/failure` with `CpuTicks`.
