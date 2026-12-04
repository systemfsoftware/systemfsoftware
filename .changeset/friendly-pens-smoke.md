---
"@systemfsoftware/vitest": minor
---

A property that runs out of time now reports what the machine gave it over its own draws: its thread's CPU time against the wall time, the share of that time Linux tasks stalled for a CPU or on memory, and hypervisor steal. It then names one of three causes. If the runner starved it, the failure says not to rewrite the test. If the draws waited on IO, timers or other threads on an idle runner, it says to take the waiting out of the draw. If a low CPU share comes with no stall or steal reading, it leaves the cause undetermined and gives the idle-machine rerun. Otherwise it gives each draw's CPU cost and says how to make draws cheaper. The stop point still counts wall time. `DrawClock` takes optional `gauges` (`MachineGauges`), exported from `@systemfsoftware/vitest/failure` with `CpuTicks` and `StallTotals`.
