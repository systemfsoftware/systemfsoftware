# @systemfsoftware/oxlint-plugin-dmmf-workflow

[![npm](https://img.shields.io/npm/v/@systemfsoftware/oxlint-plugin-dmmf-workflow?style=flat-square)](https://www.npmjs.com/package/@systemfsoftware/oxlint-plugin-dmmf-workflow)
[![license](https://img.shields.io/npm/l/@systemfsoftware/oxlint-plugin-dmmf-workflow?style=flat-square)](https://github.com/systemfsoftware/systemfsoftware/blob/main/LICENSE)

> An oxlint plugin for Effect-TS teams who want pure decisions and machines that are never left half-built.

```
x @systemfsoftware/dmmf-workflow(workflow-match-exhaustive): Match.orElse is forbidden.
  Expected: Match.exhaustive.
  Actual: Match.orElse over a closed tagged union.
  Fix: replace Match.orElse with Match.exhaustive and add an arm per tag, so a new variant fails to compile.
```

```bash
pnpm add -D @systemfsoftware/oxlint-plugin-dmmf-workflow
```

## The Problem

A business decision is meant to be a pure core — typed command in, tagged decision out. Add a `Date.now()`, an `if`, a `throw`, or a database import and it still compiles, still passes a standard lint config, and still passes its tests. The impurity is only wrong relative to a convention no tool knows about, and it surfaces months later as a test that cannot be written without mocking a clock.

A machine has the same weak spot. `@systemfsoftware/effect-machine` makes most half-finished machines fail to compile, but TypeScript cannot see a `fetch` made beside the machine, or a machine that is built and never run.

These rules refuse both, in the `decide` property of a `Workflow.make({ … })` call and wherever a file uses `Machine` from `@systemfsoftware/effect-machine`.

**Shape is not policed here.** What a decision must declare is decided by the mechanism that builds the workflow and the compiler it runs under, not by a walker reading the finished file. Channel inhabitation is refused by `Workflow.make`: its `Inhabited` constraint resolves a `never` decision or error channel, or an error channel carrying no `_tag`, to a marker whose member name is the diagnostic — `__WORKFLOW_DECISION_CHANNEL_IS_NEVER__`, `__WORKFLOW_ERROR_CHANNEL_IS_NEVER__`, `__WORKFLOW_ERROR_CHANNEL_CARRIES_NO_TAG__` — so a decision that cannot succeed, or whose failure carries nothing a consumer can dispatch on, does not compile. `async` and ambient impurity are refused by the Effect language-service policy every package inherits from this repo's shared config.

## Quick Start

```ts
// oxlint.config.ts
import dmmfWorkflow from '@systemfsoftware/oxlint-plugin-dmmf-workflow'
import { defineConfig } from 'oxlint'

export default defineConfig({
  jsPlugins: ['@systemfsoftware/oxlint-plugin-dmmf-workflow'],
  rules: { ...dmmfWorkflow.configs.recommended.rules },
})
```

```bash
pnpm oxlint .
```

On a clean codebase: `Found 0 warnings and 0 errors.`

To adopt gradually, drop the spread and name rules individually as `'@systemfsoftware/oxlint-plugin-dmmf-workflow/<rule>': 'warn'`. Entries placed after the spread override it.

## Rules

### Decisions

| Rule                           | Refuses                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workflow-match-exhaustive`    | `Match.orElse` in a `Match.tag` pipe; `Match.orElse` as the fallback of a predicate or literal dispatch over an open type (close the variant type first); or a `Match.tag` dispatch with no `Match.exhaustive` — all scoped to the `decide` body of a `Workflow.make` options object                                                                                                                      |
| `make-body-purity`             | A reference inside the `decide` body of a `Workflow.make` options object that resolves to I/O — an impure import, a module-level mutable, a mutable local, or an ambient global, in the body or in a same-file helper it calls; any use of a relative import other than constructing it (`new X(…)`, `X.make(…)`). How the body branches is not limited                                                   |
| `make-command-schema`          | A type assertion, laundering call, or `declare`d binding at the `command` property of a `Workflow.make` options object — the shapes `make`'s own type bound cannot refuse                                                                                                                                                                                                                                 |
| `workflow-variant-constructed` | A variant the decider's `Result.Result<…, …>` return annotation declares in its decision or error channel that no code path in the file constructs — `new X(…)` anywhere in the file or `X.make(…)` counts, so a variant named only in a comment or a string is reported. A variant whose class is imported rather than declared in the file is out of reach, and a `*.tst.ts` type probe is out of scope |

### Machines

Test files are exempt from the last four.

| Rule                              | Refuses                                                                                                                                                                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `machine-decide-names-every-case` | A `default` case, or `Match.orElse`, `orElseAbsurd`, `option`, `result`, `any`, `defined`, `not` or `notUndefined`, in a handler of the `on` record of `Machine.work` or `Machine.wait`, in the `command` of `Machine.work`'s `decide`, or in same-file code they call |
| `work-belongs-to-ports`           | In a file that uses `Machine`: `fetch`, timers, and the members of `Effect` and `Stream` that wrap a promise, wait, repeat, retry or time out, anywhere but inside the `X.layer({ … })` of a `Machine.Service` class. In every production file: `Effect.run*`          |
| `decision-answer-is-used`         | A statement that calls `X.decide(…)` or `Machine.run(…)` and throws the answer away, including through `void`                                                                                                                                                          |
| `machine-built-is-run`            | A `Machine.make` result that does not reach `Machine.run` in the same file, directly, through a constant, or through a function that returns it; and `void machine`. Export the program that runs the machine, not the machine                                         |
| `no-layer-any`                    | `Layer.Any`, and `any` in a type argument of `Layer.Layer`. Either one hides a missing service from the compiler                                                                                                                                                       |

A file uses `Machine` when it imports it from `@systemfsoftware/effect-machine` and uses it as a value; a type-only import does not count. In such a file, `work-belongs-to-ports` also finds a `fetch` reached through `globalThis`, `global`, `window` or `self`, an alias, destructuring, or an import from a package. A helper counts as part of a layer only while nothing outside the layer can reach it: export the helper, or call it from anywhere else, and its `fetch` is reported.

### Schemas

| Rule                         | Refuses                                                                                                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-arbitrary-in-production` | A `toCodecArbitrary` or `toArbitrary` annotation on a production schema, and any import or use of `effect/Arbitrary`, `Schema.toArbitrary`, `fast-check` or `effect/testing/FastCheck` outside tests |

No rule reads a filename to find a decision or a machine: each finds one by the call that takes it. `no-arbitrary-in-production` and `work-belongs-to-ports` read the path only to leave tests alone, helpers under `tests/` and `__fixtures__/` included, and skip a package whose lint settings declare the `test-library` or `vitest-runner` role.

## FAQ

**Q: `Failed to parse config … Unknown plugin: '@systemfsoftware/oxlint-plugin-dmmf-workflow'`.**
A: The name was placed in oxlint's `plugins` field, which takes built-in namespaces only. JavaScript plugins load through `jsPlugins`; their rules go in `rules`.

**Q: Installed, but nothing is reported.**
A: `make-body-purity`, `workflow-match-exhaustive`, and `workflow-variant-constructed` are boundary-scoped — only the `decide` property of a recognized `Workflow.make` options object is examined, and it must be an inline function or a module-scope reference (shorthand included) in the same file. `workflow-variant-constructed` reports nothing unless the decider's return annotation declares a `Result.Result<…, …>` channel whose variants this file declares itself.

**Q: `fetch` is reported inside `Source.layer({ … })`.**
A: `Source` is imported. A rule reads one file, so it cannot tell that an imported class is a `Machine.Service`. Write the layer in the file that declares the class.

**Q: `ManagedRuntime` is not reported.**
A: A host that calls your code, such as a web framework, needs one.

**Q: What gets past these rules?**
A: `Reflect.get(globalThis, 'fetch')`, a dependency that does the work itself under another name (an HTTP client, for example), a lint-disable comment, an open match in a helper imported from another file (each rule reads one file), and a `command` that leaves out part of the answer it receives.

## Requirements

`effect` and TypeScript 5.0+ as peers. Rules read syntax only; no type information or `tsconfig` wiring needed.

## Contributing

[AGENTS.md](https://github.com/systemfsoftware/systemfsoftware/blob/main/packages/oxlint-plugin/AGENTS.md)

## License

[Apache 2.0](https://github.com/systemfsoftware/systemfsoftware/blob/main/LICENSE)
