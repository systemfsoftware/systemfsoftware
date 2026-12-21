# Concepts

Shared domain vocabulary for systemfsoftware — entities, architectural contracts, named processes, and verification mechanisms with precise repo meaning.

Glossary only, not a spec or catch-all. Every term defines what it is, its boundaries, and the deterministic gate that enforces it.

---

## Cell Architecture

### Cell

One five-phase sandwich chain that mediates between outside I/O and pure business decisions.
Compiled from a continuation chain:

1. `read` (impure, gathers input and state via services `R`, returns command `Encoded`)
2. `decode` (pure, library-derived via the workflow's command schema; failures route to `CommandRejected`)
3. `decide` (pure core, inside `Workflow.make`, one closed dispatch under the repo's syntactic rule)
4. `encode` (pure, library-derived via decision and error schemas)
5. `write` (impure, exhaustive handler record over outcome tags plus `CommandRejected`)

A Cell is typed `Cell<in I, out A, out E = never, out R = never>` and exposes `run: (input: I) => Effect<A, E, R>`.
Only `read` and `write` handlers may access context services (`R`) or fail with infrastructure errors (`E`).

_Gate:_ Typecheck via `pnpm --filter @systemfsoftware/effect-cell-types typecheck` and lint via `@systemfsoftware/oxlint-plugin-cell-architecture`.

### Workflow

A pure decision function with one closed dispatch under the repo's syntactic rule: typed command in, `Result<Decision, Error>` out. Zero I/O, zero services, zero ambient clocks or random generators. This is not a McCabe path-count limit: closed dispatch over many variants is valid, and the existing first-statement defensive-guard carve-out may make syntactic CC 2. Ordinary pure predicates and helper functions are permitted.

Created exclusively via `Workflow.make({ command, decision, error, decide })`:

- `command`: A typed schema class; no instrumentation map is required by the public default.
- `decision`: A schema declaring either an exclusive choice of tagged variants or a list of events (`Schema.Array(EventUnion)`); no family `Symbol.for` brand is required by the public default.
- `error`: An `S.TaggedError` variant, a union of tagged errors, or `Schema.Never` if the decision cannot fail.
- `decide`: Total decision function ending in `Match.exhaustive` or `Match.orElse`.

The `WorkflowBrand` phantom type guarantees that only values produced by `Workflow.make` are accepted by `Sandwich.decide`.

_Gate:_ Typecheck and structural `@systemfsoftware/oxlint-plugin-dmmf-workflow` rules selected by the resolved `Workflow.make` constructor, never by a filename suffix.

### Controlled Machine

An explicit stateful workflow accessed only through `@systemfsoftware/effect-machine`. `Machine.define -> Machine.wire -> Machine.finalize` owns its identity, version, state schemas, events, transitions and Effect-backed work; only `finalize` mints the private `SealedMachine` accepted by a controlled production runner. The vendored XState runtime is the only transition interpreter. Its Effect service requirements and actor `Scope` reach the composition root unchanged, and raw vendored APIs and types never reach consumers. One-shot linear Effects are not Controlled Machines and are not compelled to become one.

_Gate:_ Tstyche 8 assertions under `packages/effect-machine/test-types/` on the same TypeScript 7.1 compiler as production, covering incomplete construction, exact active-state wiring, initial-state context, terminal-handler inference, invariant-`R` service/layer closure, rejection of `unknown`/`any` over-claiming and named missing-service diagnostics from the direct options-layer signature; API and package checks prove that public declarations contain no vendored names or paths.

### Domain Guard

A state-selection predicate or fallback in imperative shell configuration, including an `onDone` `_tag` predicate array or wildcard transition target. Domain routing belongs in a branded pure decision returning a closed transition directive; pure predicates inside that decision are not Domain Guards. Outside the pure decision, the August R18 plumbing ceiling remains provisional 7 with a hard cap of 10 rather than a universal `CC = 1` rule.

_Gate:_ Structural transition call-edge and shell-configuration lint, with transitive imported-helper coverage and the unchanged pure `settleRemoteRead` helpers as a positive control.

### Transition Rejection

The tagged outcome returned when an event has no enabled transition in an actor's live state. The boundary sends a fresh event object and correlates root-only `@xstate.transition` inspection receipts by event identity: XState returns a fresh snapshot for every handled event, including a self-transition, and preserves the previous snapshot's identity for an ignored event. It is a runtime result, not a static proof about an asynchronous actor's current state or a pre-send snapshot comparison that interleaved work can invalidate.

_Gate:_ The typed send error channel and real-beta actor checks covering ignored events, legitimate self-transitions and receipt isolation across timers, child events and queued sends.

### Decision Family Brand

An optional `Symbol.for` token that may brand decision variants when a consumer needs nominal family separation beyond a schema's tagged union. It is not required by the public `Workflow.make` default and grants no filename or discovery semantics.

_Gate:_ Typecheck only at consumers that opt into the brand; ordinary tagged unions need no additional mechanism.

### Sandwich

The lawful stage builder constructor (`Sandwich.named(name)`) enforcing the 5-phase sequencing at compile time:
`Sandwich.named(name)(readFn).decide(workflow).write(handlers)`
Phases cannot be reordered or skipped. Handlers in `write` must be exhaustive over all encoded decision variants, domain error variants, and `CommandRejected`.

_Gate:_ TypeScript compiler checks on stage builder method chains and exhaustive handler record parameters.

### CommandRejected

The system error generated automatically in Phase 2 (`decode`) when raw input from `read` fails schema validation against the workflow's command schema. Handled explicitly in Phase 5 (`write`) without invoking `decide`.

_Gate:_ Compiler failure if `CommandRejected` is missing from `Sandwich.write({ ... })`.

### Grain Table

The three-way classification of operations by their relationship to service requirements (`R`):

1. **Wiring closure**: Eliminates `R` at the application composition root (`main.ts`) once via `Cell.provideContext(context)`. Never performed mid-pipeline or inside domain cells.
2. **Interpretation**: Executes the fiber at the outside boundary (`runtime.runPromise`, `NodeRuntime.runMain`). Requires $R = \text{never}$.
3. **Work**: Maintains `R` open as cell arrows compose (`andThen`, `zip`, `flatMap`, `map`).

_Gate:_ Structural AST rules reject `Cell.provideContext`, `Effect.provide`, `Layer.build` and Effect execution inside domain cells and `Machine.define` tasks, actions and rejection handlers.

### Store

A port over shared state that outlives one interaction and ships a law suite that its in-memory fake and its real adapter both pass. A port with no law suite is not a store.

_Gate:_ `review` — `compound-packs/testing/port-fakes-share-a-contract-suite.md`.

### Unit of Work

A store-owned SERIALIZABLE transaction that runs one sandwich's read, decision, and save together and re-runs the whole sandwich when Postgres reports a serialization failure (40001) or a deadlock (40P01). The open unit is a handle: a store's decision-serving reads and saves are operations on it, and only the store's `unitOfWork` mints one.

_Gate:_ TypeScript compiler rejects a read or save with no unit and a cell run outside `unitOfWork`; the cell-architecture handle rules hold the unit module to the handle kind.

---

## Boundary Testing & System Oracles

### Boundary Adapter

Code that translates between in-memory Effect workflows and external wire protocols, databases, or operating system resources.

_Gate:_ `@systemfsoftware/oxlint-plugin-test-discipline` rules.

### Local System Oracle

A real, disposable local operating system resource used to verify boundary adapters without mocks:

- Loopback TCP listeners on ephemeral ports (`127.0.0.1:0`)
- Temporary directories and files (`memfs` or real tmpdirs)
- Embedded in-process engines (`@electric-sql/pglite`, sqlite in-memory)
- Real child processes

Mocks of platform drivers (`net`, `fs`, `child_process`, `sql`) are prohibited by architectural doctrine and Oxlint rules.

_Gate:_ `@systemfsoftware/oxlint-plugin-test-discipline(no-driver-mocks)` AST lint check.

### Dual-Condition Check

A boundary verification requirement: every boundary adapter test must assert both acceptance (active server responds correctly) and immediate refusal (closed socket or unavailable path refuses without hanging or leaking descriptors).

_Gate:_ `review` — verified in test suites for network and process boundaries.

### Differential Test

A test that runs two implementations on the same generated input and accepts only when a relational oracle holds or both sides fail identically, proving parity without a hardcoded expected value. Lives in a `tests/*.differential.test.ts` file.

_Gate:_ `@systemfsoftware/oxlint-plugin-test-discipline(differential-test-requires-harness)` — the file must import and invoke the differential harness.

### Metamorphic Relation

A property relating a system's own output on a seed input to its output on a transformed follow-up input, checked without any expected output value; the input transformation replaces the oracle's second implementation.

_Gate:_ expressed through the same harness and supervisor as a Differential Test.

### Failure Record

What a failing spec prints for the agent that has to fix it. It leads with where the error was raised outside the spec libraries, then lists the steps up to the failing one and the cell decisions each step caused, and ends with a rerun command. It carries a replay value only when a generator chose the run. Rendered by the spec runner alone, from the spans the steps and cells ran in.

### Failure Corpus

A spec family's set of fixtures with a known injected defect, rendered in-process through the runner. It proves that each failure record names the defect's file, and that the raising frame comes first when the failure has one.

---

## Schema & Property Law

### Generated Schema Law

Bidirectional identity and encoding stability laws automatically derived for exported schemas via `@systemfsoftware/effect-schema-law` and `@systemfsoftware/effect-schema-vite`:

1. `decode(encode(valid)) === valid`
2. `encode(decode(wire)) === wire`

Derived from the schema's own arbitrary generators.

_Gate:_ `pnpm --filter <pkg> test` running inline schema law property suites.

### Recursion Budget

A declared limit on recursive schemas (`Schema.suspend`) defining maximum depth (`maxDepth`) and decay shape (`depthSize`) enforced by `@systemfsoftware/effect-schema-recursion-budget`. Prevents stack overflows and generator hangs during property-based testing.

_Gate:_ `pnpm --filter @systemfsoftware/effect-schema-recursion-budget test`.

### Residual Filter

A refinement filter where arbitrary test data is produced via rejection sampling rather than constructive generation. Explicitly annotated with `arbitrary: { residual: true }` to satisfy the `@systemfsoftware/oxlint-plugin-effect-schema` checks.

_Gate:_ `@systemfsoftware/oxlint-plugin-effect-schema(schema-filter-constructive-generation)` lint check.

---

## Workspace & Build Pipeline

### `@systemfsoftware/source` Export Condition

A custom `exports` subpath condition declared by tsdown that maps imports directly to TypeScript source (`./src/*.ts`) during local development and testing. Enables immediate type checking and test execution without intermediate compilation. Stripped from published package manifests.

_Gate:_ `node scripts/tools/pack-all.mjs` verifying clean publishConfig exports.

### Internals Package

A workspace package whose source is not consumer-safe: sibling packages cannot compile against it. Its export map carries no `@systemfsoftware/source` condition, so workspace importers resolve its `dist/`. Today these are the toolchain packages without a tsdown config.

_Gate:_ `pnpm lint:conventions`: gritlint's `source-resolution/internals-export-map` fails when a package without a `tsdown.config.ts` carries the condition in its export map.

### Evaluator Surface

A file or script whose sole purpose is to evaluate or gate other code (CI workflows, linter rules, test-discipline plugins, changeset checks).
_Rule:_ An Evaluator surface must always be modified in its own isolated commit, never bundled with the code it judges.

_Gate:_ `review` and commit-message inspection in CI.

### Drift Gate

An automated check that re-runs code generation or schema derivation and asserts zero git diff against committed artifacts. Guarantees that generated documentation, API declarations, and bindings never diverge from source code.

_Gate:_ `git status --short` clean check in CI workflows following build/api-extractor steps.

### Input-Hash Completeness

The property of a build cache key where every file, environment variable, tool binary, and dependency capable of influencing output is captured. An incomplete key allows silent stale passes.

_Gate:_ Turbo task cache configuration in `turbo.json`.

---

## Mutation Testing

### Mutated Set

The pure decision bodies mutation testing mutates: `Workflow.make` decision callbacks and `Machine.define` guards, pure transition updates and idempotency-key selectors, discovered structurally through resolved imports and constructor boundaries. No filename suffix, checked-in manifest or generated source grants membership. A package with no such bodies carries no mutation script; an enrolled package whose discovery returns zero targets fails instead of reporting a vacuous pass.

_Gate:_ CI-only structural discovery and the Mutation workflow; discovery inputs enter Turbo's cache key, and no local mutation run is permitted.

---

## Release Pipeline

### Intent Versioning

The pnpm-native release model where semantic version changes are authored as intent files in `.changeset/*.md`. Consumed during release workflows by `pnpm version -r` to update `package.json` files and generate changelogs.

_Gate:_ `.github/workflows/changeset-check.yml`, calling pnpm-release-management's reusable changeset check at a pinned commit.

### Release Set

The exact set of non-private workspace packages whose current version has not
yet been released — a version with no corresponding `<pkg>@vX.Y.Z` git tag.
Computed from git tags, not a registry: these packages are distributed as Nix
flake outputs consumed from git refs, so the tag is the durable record that a
version shipped.

_Gate:_ `scripts/tools/cycle.ts` (via `scripts/tools/plan-release.ts`) computes the set during CI release dispatch.
