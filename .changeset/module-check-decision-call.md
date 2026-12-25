---
"@systemfsoftware/module-check": minor
---

Second rule: a `Workflow.make` decision from `@systemfsoftware/effect-machine` is called in one shape only. Production code may declare or plainly re-export it, pass it to `yield* Workflow.decide(decision, command)` directly in the generator body of a named `Effect.fn('<name>')`, or set it as `decide: { workflow: decision, command }` in `Machine.work`. A test file named `*.{test,spec}.{ts,tsx,mts,cts}` may call `decision.decide(command)` directly, as may `@systemfsoftware/effect-machine` itself. Direct calls, `.decide` calls in production, `Effect.fromResult(...)`, aliases, renames, passing or storing the decision, `Workflow.decide` outside the named generator body, computed access and unreadable hops are refused with the file, the call and the fix.
