---
title: Failures travel as typed errors; only a broken invariant is a defect
module: effect-machine
component: Failure, no-undeclared-defect, no-forced-answer, no-lost-cause, no-logging-in-catch
tags: [errors, effect, defects, error-reporter, cause, failure]
problem_type: architecture_pattern
track: knowledge
applies_when:
  symptoms:
    - An ordinary failure is turned into a defect with Effect.die or Effect.orDie
    - An answer is forced out of Option, Result or a synchronous Schema codec
    - A caught error or cause is dropped, logged, or replaced with a constant
  root_cause: The typed error channel is treated as an inconvenience at the call site instead of the path to the application's single reporter boundary
  resolution_type: invariant
---

# Failures travel as typed errors; only a broken invariant is a defect

## The wrong assumption

The tempting shortcut is: "a failure I cannot handle here should crash immediately so it reaches the top." In Effect that produces `Effect.die`, `Effect.orDie`, `getOrThrow`, a synchronous Schema codec, or a catch that discards its argument and returns a constant. The shortcut is wrong because it erases the distinction the error channel exists to make.

A failure that can happen while our own code has no bug — a network or storage error, stored or wire data that fails a schema, caller input, configuration, or a missing runtime binding — is a **typed error**. It belongs in `E` (or `Result.err`) and travels upward unchanged until a caller decides something different or the application's single reporter boundary writes it once. A **defect** is different in kind: reaching it means our own code broke an invariant it was supposed to make unrepresentable. Only a broken invariant is a defect, and only `Failure.die` with a named `Failure.Defect` class may raise one. That class carries `Fatal` severity so the top reporter can tell an invariant failure from an expected refusal.

The second wrong assumption is that a catch site must do something visible with the failure. Dropping the cause with `Effect.ignore` or a no-parameter catch, swallowing a failure into a fallback, or logging inside the catch all destroy the chain the top reporter needs and duplicate the report. The correct move at an internal layer is to let the typed error travel unchanged; wrap it once at a port with its original cause; report it explicitly at `Warn` only for work whose loss is acceptable; or branch on one known named error with `catchTag`.

The third wrong assumption is: "the function names I remember are the functions this version exports". A rule list or a review finding can then name a function that the installed module does not export, so the check silently never matches and a reviewer approves an imagined guard.

## How to spot it

Ask the line before choosing a shape:

> Can this failure happen while our own code has no bug (network, storage, stored data, input, configuration, a missing binding)?
>
> - **Yes:** return it as a typed error and let it travel.
> - **No:** the invariant is broken. Raise it with `Failure.die(new <DefectClass>({ message: '...' }))`.

A rule list or a review finding that names a function without reading the installed module is making the third assumption.

Shapes that violate the line are visible in review and in lint:

| Refused shape                                                                                                                                                     | Allowed shape                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Effect.die`, `Effect.orDie` and their siblings in Effect modules                                                                                                 | `Failure.die(new InvariantBroken({ message: '...' }))` for a broken invariant; otherwise `Effect.fail(new BoundaryError({ cause }))`                                                                                                    |
| `throw` in a function that is or returns an Effect                                                                                                                | Return the typed error with `Effect.fail`, or raise the invariant with `Failure.die`                                                                                                                                                    |
| `Option.getOrThrow`, `Result.getOrThrow`, `getOrThrowWith`                                                                                                        | `Option.match`, `Result.match`, `Effect.fromOption`, `Effect.fromResult`                                                                                                                                                                |
| `Schema.decodeSync`, `Schema.encodeSync`, `Schema.decodeUnknownSync`, `Schema.encodeUnknownSync`                                                                  | `Schema.decodeUnknownEffect`, `Schema.encodeEffect`; `Formatter.formatJson` for JSON text; `<Schema>.make(...)` for a fixed literal of our own                                                                                          |
| A `catchCause`, `catchDefect`, `catch`, `mapError`, `tapError` or sibling callback with no parameter or an unused parameter; a catch that answers with a constant | `Failure.wrap(operation, (cause) => new PortError({ cause }))`; `Failure.bestEffort('refresh the cache')(operation)`; `Failure.bestEffortOr('refresh the cache', fallback)(operation)`; `Effect.catchTag('NamedError', (error) => ...)` |
| `Effect.ignore`, `Effect.orElseSucceed`, or `Effect.option` on a failure nobody reports                                                                           | `Failure.bestEffort('refresh the cache')(operation)`, `Failure.bestEffortOr('refresh the cache', fallback)(operation)`, or report before narrowing with `Effect.tapError`                                                               |
| Logging with `Effect.log*` or `console.*` inside `catch`, `tapError`, `tapCause` or `onError`                                                                     | Let the error travel; the application's top `ErrorReporter` writes it once                                                                                                                                                              |
| Catching one known error with `catchTag`                                                                                                                          | Allowed: it is a decision on a known error, not a lost cause                                                                                                                                                                            |

A test file, fixture, or story is outside these propagation rules. A script and a build configuration are not: both are production code that must carry or report failures honestly.

## Why the allowed shapes hold

- `Failure.wrap` maps only the typed failure channel and requires the port error to hold the caught failure as `cause`. Interruption passes through untouched and an existing defect stays a defect.
- `Failure.bestEffort` and `Failure.bestEffortOr` report the cause through `ErrorReporter.report` at `Warn`, with the required operation name in the message and in `[ErrorReporter.attributes]` as `operation`; the failure's attributes are kept, and an ignored failure stays ignored. Interruptions pass through. The library installs no reporter; the application installs it at its top boundary.
- `Failure.Defect` is the only argument type `Failure.die` accepts. A string, plain `Error`, Schema error, or ordinary tagged error is refused at the compiler with the line's question and the instruction to return it as a typed error.
- `Formatter.formatJson` in Effect 4.2.2 returns JSON text without an error channel, so no JSON helper hides an `orDie` behind a friendly name. Anything with a refinement or transform goes through `Schema.encodeEffect` so its `SchemaError` travels.
- `catchTag` stays because handling one named error is a decision on a known failure. A catch-all or a callback that never reads the caught error is not a decision.

## What would have caught it

- A type that refuses `Failure.die('message')`, `Failure.die(new Error(...))`, and `Failure.die(new BoundaryError(...))`, forcing a declared `Failure.Defect` class.
- A type on the port-wrapping helper that refuses an error class without a `cause` field, so a wrapped failure cannot silently lose its origin.
- The one question of the line, placed in the refusal message next to the exact call for each answer, so a reviewer or agent fixes the site in one step instead of inventing another crash path.
- A refusal of every forced-answer and swallowed-cause shape at error on a clean tree, with test files, fixtures, and stories exempt and scripts and build configuration in scope.
- A check that reads the installed `effect` module and verifies every entry of `DEFECT_EXPORTS`, `FORCED_ANSWER_EXPORTS`, `LOST_CAUSE_CALLBACK_EXPORTS`, and `LOST_CAUSE_SWALLOW_EXPORTS` exists, reporting an empty missing list.
