# @systemfsoftware/decision-sandbox

Runs a bundled entry — a decision together with the tests that reach it — in a QuickJS context where the host
capabilities do not exist. Code that reads the clock, draws randomness, opens the network, touches the process or
calls a Node built-in throws, naming what it tried to use.

## What it proves

For the inputs the run actually executed, the entry did not need a host capability. Every path that ran is covered:
if a decision called `Date.now`, `Math.random`, `fetch`, `process`, or a `node:fs` export, the run failed and the
error names that capability. Pure helpers stay importable from modules that also import I/O, because the stub throws
when the export is used rather than when the module is imported.

## What it does not prove

- **Paths no test runs.** Only executed paths are covered. A branch the run never took can still use the clock.
- **Code that detects its environment.** A branch on `import.meta.vitest`, `typeof process` or similar can behave
  differently in the sandbox than on the host.
- **Static analysis.** This is execution, not inspection: it does not read code, does not know what a test was meant
  to cover, and does not produce coverage or mutation information.
- **Language or engine parity.** The bundle is evaluated by QuickJS, not by V8. See "Known limits".

## Protocol

An entry is a TypeScript or JavaScript module. It must set one global (default `__decisionSandboxRun`) to a function.
The sandbox loads the bundle, calls that function and returns its value:

```ts
// entry.ts
import { decide } from './decide.js'

Reflect.set(globalThis, '__decisionSandboxRun', () => decide({ amount: 3 }))
```

The returned value is dumped from QuickJS; JSON-shaped values survive intact. The call happens in a fresh context
with the capability prelude already applied. Module state starts fresh per run.

In-source `import.meta.vitest` blocks are live in exactly one module: the run's subject. Pass that module's path as
`liveModule` (the CLI's `--live-module`); the entry is usually the subject, while an external test file is not. In every
other bundled module the flag is `undefined`, as the test runner makes it, so imported modules' blocks are dropped.
The sandbox owns that flag: passing it in `define` is refused.

A run that reaches its deadline says which side hung: a promise left pending while the job queue was empty, or a job
queue that never drained. The two are different faults — the first awaits something the sandbox will never settle, the
second cannot make progress inside the engine.

## CLI

```sh
npx decision-sandbox run ./entry.ts --condition @your/source --alias vitest=./test-harness.ts --live-module ./entry.ts
```

| Option                      | Meaning                                                                    |
| --------------------------- | -------------------------------------------------------------------------- |
| `--condition <name>`        | esbuild resolve condition, repeatable                                      |
| `--alias <module>=<path>`   | replace a module specifier with a path, repeatable                         |
| `--define <key>=<value>`    | esbuild define, repeatable (not `import.meta.vitest`; use `--live-module`) |
| `--host-module <specifier>` | treat a specifier as a host module whose exports throw, repeatable         |
| `--run-global <name>`       | the global the entry sets to its run function                              |
| `--timeout-ms <millis>`     | deadline for load and run, per entry                                       |
| `--live-module <path>`      | the one module whose in-source block is live (the run subject)             |
| `--help`                    | usage                                                                      |

Exit status: `0` every entry ran; `1` an entry failed; `2` bad usage. A failed run prints the stage and the thrown
message.

## Programmatic API

```ts
import { runSandbox } from '@systemfsoftware/decision-sandbox'

const result = await runSandbox({
  entry: new URL('./entry.ts', import.meta.url).pathname,
  conditions: ['@your/source'],
  aliases: [{ module: 'vitest', path: new URL('./harness.ts', import.meta.url).pathname }],
  liveModule: new URL('./decision.ts', import.meta.url).pathname,
})
// result.value is whatever the run function returned
```

Every input is explicit: entries, resolve conditions, aliases, defines, the run global, the timeout, extra host
modules, and the live module. Nothing about a particular repository, package layout or test runner is assumed;
aliases are how a test framework (Vitest or a harness of your own) is bridged into the bundle.

Failures reject with a `SandboxError` whose `detail` names the stage (`the bundle failed to build`, `the bundle
failed to load`, `<run global> failed`) and the underlying message.

## Known limits

- **Class fields are down-leveled.** QuickJS cannot parse every ES2022 class-field form that current bundlers emit, so
  the bundle is built with ES2022 class fields lowered. Behavior is preserved, but the sandbox runs different syntax
  than Node would.
- **Top-level await at scale.** Making every module's block live at once (defining the flag globally) has produced a
  QuickJS bytecode failure (`stack underflow`) on a large graph; the per-module rule avoids that configuration. The
  failure is the engine's, not the sandbox's; it is reported as `the bundle failed to load`.
- **No clock, at all.** The property engine you bridge in must not read the clock itself. The sandbox never provides
  one, because a decision reachable from the run would gain it too.
- **Value dumps.** The returned value crosses the VM boundary as dumped data. Functions, prototypes and cycles do not
  survive; return JSON-shaped results.

## License

Apache-2.0.
