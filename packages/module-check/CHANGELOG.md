# @systemfsoftware/module-check

## 0.1.0-beta.5

### Patch Changes

- Move the test suites of the packages into private test packages under `test/`. Published exports and source files are unchanged; the packed manifest no longer declares a `test` script or test-only development dependencies.

## 0.1.0-beta.4

### Minor Changes

- The module check now accepts a decision's `decide` as the `subject` of a property in a test file: `it.prop(name, { of, subject: decision.decide }, predicate)`. It used to refuse this, so a decision in a checked package could be tested by examples but not by properties. Every other use of `decide` as a value is still refused, in test files and in production code.

## 0.1.0-beta.3

### Minor Changes

- `module-check` no longer refuses a file for its length. The `[line-limit]` rule is gone; a file is judged only by what it holds.

- `module-check` now also runs as a Vite plugin, for Vite, Vitest and tsdown: `moduleCheck()` from `@systemfsoftware/module-check/vite` stops the build or the test run and lists each file with the change to make.

  It also refuses a file that only declares types and schemas when one other file is all that reads it (`[single-reader-shape]`). Move the declarations into that file. A file that another package can reach, or that holds a function or a boundary, is left alone.

## 0.1.0-beta.2

### Minor Changes

- Second rule: a `Workflow.make` decision from `@systemfsoftware/effect-machine` is declared as a direct top-level `const` and called in one shape only. Production code may declare or plainly re-export it, pass it to `yield* Workflow.decide(decision, command)` with a known decision directly in the generator body of a named `Effect.fn('<name>')` (including its `{ self: this }` method form), or set it as `decide: { workflow: decision, command }` in `Machine.work`. A test file named `*.{test,spec}.{ts,tsx,mts,cts}` may call `decision.decide(command)` directly, as may `@systemfsoftware/effect-machine` itself. An unreadable workspace import or re-export is refused once at the import or export; imports from outside the workspace and `import type` are not refused. Direct calls, `.decide` calls in production, `Effect.fromResult(...)`, aliases, renames, passing or storing the decision, a `Workflow.make` call that is not a top-level `const` initializer, `Workflow.decide` with a parameter or unresolved first argument or outside the named generator body, a module namespace held as a value, naming `MadeWorkflow` or `WorkflowBrand` in an annotation, computed access and unreadable hops are refused with the file, the call and the fix.

- `module-check` now refuses a file with more than 400 lines of code (`[line-limit]`). A line counts when at least one token that is not a comment stands on it; blank lines and lines holding only a comment do not count. Every checked source file is covered, with no exemption by name, folder, kind or generated-code marker, and no option changes the limit. The finding gives the count and the limit and says to move one top-level declaration when the file holds several, to take the parts of a single declaration that stand on their own out of it, or to take the parts of a file without declarations that stand on their own out into files named for what they do, never into numbered parts.

- `module-check` now also refuses a file whose exports form two or more groups that share nothing (`[unrelated-exports]`). The finding lists each group and says to join them in one exported union when they are alternatives of one thing, and otherwise to give each group its own file. A file that only renames imports is told to re-export them instead.

- The outcome of `yield* Workflow.decide(decision, command)` is read in full. An answer forced out, half read or whose typed errors are swallowed is refused as `[whole-answer]`. Whole reads with an exhaustive `Match`, lists iterated over every member, one-variant outcomes and decisions without errors pass. A `switch` on the tag is refused, because one that leaves a case out still compiles. An outcome returned or passed whole to a helper is accepted because the caller is not followed.

## 0.1.0-beta.1

### Minor Changes

- First release. `module-check --project .` reads the TypeScript files of one package and refuses a file that holds more than one boundary: a `Workflow.make` decision, a `Machine.make` machine (or a durable `Workflow.make` from `effect/workflow`), a `Context.Service` or `Machine.Service` service, a `Layer` or `X.layer` layer, or a `drizzle-orm` table. Service and its layer count as two boundaries. It takes the file list, `paths` and `customConditions` from the package's `tsc --showConfig` and follows `references`, so it checks what the type check sees. It follows a name through local and workspace imports and re-exports, fails closed on a hop it cannot read, writes no file, and reports only files of the package it was run on. Each finding names the file, line, column, what was found and the split to make.
