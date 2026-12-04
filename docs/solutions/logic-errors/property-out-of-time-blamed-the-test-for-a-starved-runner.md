---
problem_type: logic_error
---

# An out-of-time property blamed its own draws when the runner starved it

`PropertyOutOfTime` in `@systemfsoftware/vitest` (its text comes from `outOfTimeText`) always called the stop "the
property's own cost, not a fault in the runner". It measured nothing about the machine. A property's stop point counts
wall time, so a draw that waits for a CPU looks exactly like a costly draw.

On a CI runner where several Vitest processes, each sizing its worker pool to every CPU, shared six vCPUs, the same
seeds drew 25–120× slower than on an idle desktop. Every failure was a time-out, none a counterexample, and the message
sent readers to rewrite sound tests.

## Invariant

A failure message may only name a cause it measured. Before blaming the property, measure what the runner gave it over
the draws' own window:

- thread CPU time against wall time;
- the deltas of the `/proc/pressure` `total=` counters (CPU some, memory some and full) over wall time, not the 10 s
  averages, which blur a window that is often shorter;
- the delta of `/proc/stat` steal ticks over total ticks.

Then name one of three causes: the runner starved the property, the draws waited (low CPU share on an uncontended
runner), or the draws cost. When the CPU stall reading is missing, a low CPU share has no single cause, since steal cannot show tasks queued for a
CPU: say it
is undetermined and give the idle-machine rerun, never advice to change the test.

The stop point stays on wall time. A CPU-time stop point would let a starved property overrun Vitest's own timer.

## Smells

- An error message that states a cause in a fixed sentence, with no reading behind it.
- A null reading treated as zero, so "unmeasured" reads as "idle".
