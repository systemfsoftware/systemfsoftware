---
"@systemfsoftware/effect-machine": minor
---

Add `Process`: a whole business process as typed stages. Each stage is a tagged schema. Each step is a pure function that gets the stage before it and the facts its own stage needs, and answers with the next stage's data or a declared error. Facts are read in `gather`, the only part that does I/O, so the steps never learn where they come from. These do not compile: a skipped stage, a step that takes an earlier stage or does I/O, a stage value written by hand, a needed fact nobody gathers or a step ignores, an undeclared event or error, and a declared one that never happens. Two processes join with `andThen` when the last stage of one is the command of the next, and the result is a process again. Data that breaks its stage's schema, or a gathered fact that breaks its own, is refused as `Process.IllegalStage`.
