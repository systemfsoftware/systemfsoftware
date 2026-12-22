---
title: Controlled XState Effect - Plan
type: feat
date: 2026-12-20
topic: controlled-xstate-effect
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Controlled XState Effect - Plan

## Goal Capsule

- **Objective:** Effect users can run explicit stateful workflows whose invalid definitions, events, snapshots and service wiring fail at a controlled boundary, while pure decisions stay small.
- **Means:** Add one owned `@systemfsoftware/effect-machine` boundary over a fixed vendored XState v6 / `@xstate/effect` beta revision, and narrow `effect-cell-types` to the pure `Workflow` decision its machines need. Existing consumers keep the published `effect-cell-types` from npm.
- **Product authority:** This plan covers `effect-machine` and `effect-cell-types`. Changes to any other package, including lint plugins, mutation configuration and the `RemoteObservation` migration, along with durable outbox design and cross-command transaction redesign are outside active scope.
- **Open blockers:** None.

---

## Product Contract

### Summary

Introduce a thin `@systemfsoftware/effect-machine` package that exposes only owned types while XState remains the sole orchestration runtime. Narrow `effect-cell-types` to pure decisions, and leave its existing consumers on the version published to npm.

### Problem Frame

`effect-cell-types` gives single-command decisions a useful pure core, but a multi-step operation currently assembles its own state, clocks, retries and recursion. `RemoteObservation` demonstrates the resulting split: a pure settlement decision sits inside a hand-written polling shell whose legal states and transitions remain implicit.

The XState Effect beta supplies the missing actor, timer, transition and persistence mechanics, but its raw API permits ignored events and exposes runtime types that do not express every repository invariant. Consumers need those mechanics without inheriting unsafe values, missing service requirements or another framework-specific taxonomy.

### Key Decisions

- **A controlled owned API sits over the vendored beta.** (session-settled — chosen over direct raw beta consumption: the public boundary must close illegal states and hide beta churn.) Governs R1, R2, R3.
- **The boundary lives in a separate core package.** (session-settled — chosen over a type-only facade or a thick statechart DSL: only missing invariants belong in the wrapper, with no second runtime.) Governs R2–R10.
- **Event application uses inspection-correlated native snapshot identity.** (session-settled — chosen over a duplicate transition matcher, state-tag comparison or racy pre-send snapshot capture: XState inspection receipts carry the originating event and preserve snapshot identity only for an ignored event.) Governs R6.
- **The native snapshot codec remains the serializer, with an owned version guard.** (session-settled — chosen over a custom envelope and serializer: the native codec owns transport and machine identity but does not compare the snapshot's machine version with the definition's version.) Governs R9.
- **Production and type assertions share TypeScript 7.1.** (session-settled — chosen over compiling production on TypeScript 7.0 while running assertions on TypeScript 6: TypeScript 7.1.2 and tstyche 8.0.0 passed the same positive and negative prototype corpus without a second compiler.) Governs R19, R24.
- **Only finalized machines execute in controlled stateful programs.** (session-settled — chosen over optional partial construction and runtime validation: the typestate prototype closed draft, wired and raw-Effect execution, while also showing that exact `wire` keys, final-output inference and layer coverage need explicit type contracts.) Governs R25–R27.
- **Existing consumers stay on npm.** (session-settled — chosen over migrating them here: a breaking release must not force edits across the workspace.) Governs R32.

### Actors

- A1. **Workflow author:** defines a machine, pure decisions and Effect-backed tasks through the owned API.
- A2. **Composition root:** provides required Effect services and owns actor scopes.
- A3. **External resource:** serves reads or accepts idempotent writes behind an Effect service.

### Requirements

**Vendoring and package closure**

- R1. A fixed upstream revision of the XState v6 beta and `@xstate/effect` beta is vendored as read-only third-party source outside the workspace's lint and review coverage, with updates only through the repository's vendoring mechanism and an integrity check refusing local edits against the recorded upstream revision.
- R2. Only `@systemfsoftware/effect-machine/src/internal/vendor-bridge.ts` may import the vendored runtime, and that module re-exports nothing from it. Every other source file in the package refuses static, type-only, re-exported, dynamic and relative-path imports of the beta through the built-in `no-restricted-imports` rule. No other package can name it: the beta is not an installed dependency, and only this package's `tsconfig` maps it.
- R3. The owned package lives in the dependency graph's `core` layer, and its API Extractor rollup, attw resolution, `.d.ts`, `.d.ts.map` and published dependency fields contain no vendored names, paths or types; private bundled runtime JS is outside that textual prohibition.

**Machine definition and type safety**

- R4. One `Machine.define` declaration supplies the machine identity, version, input, state schemas, event schemas, transitions and Effect-backed work, with XState as the only transition interpreter.
- R5. Each active state exposes only its valid context, and terminal states form an exhaustive tagged union of successful output or tagged failure.
- R6. `ControlledActor.send(rawEvent)` returns `Effect<Applied<State, Context>, TransitionRejected | ActorStopped | EventDecodeRejected | OnDecisionErr, never>` and returns `ActorStopped` before attempting event decode when the actor is already stopped. `OnDecisionErr` is the union computed from `Machine.on` entries, defaulting to `never` when no such entries exist; background read/timer decision failures surface through `runUntilFinal`, not an unrelated `send`. `Applied` is `{ readonly _tag: "Applied"; readonly state: State; readonly context: Context }`; `TransitionRejected` is `{ readonly _tag: "TransitionRejected"; readonly currentState: string; readonly event: Event }`; `ActorStopped` is `{ readonly _tag: "ActorStopped" }`; and `EventDecodeRejected` is `{ readonly _tag: "EventDecodeRejected"; readonly rawEvent: unknown; readonly issue: Schema.SchemaError }`, with `issue` represented in memory by `Schema.instanceOf(Schema.SchemaError)` and not required to JSON round-trip. Every send uses a fresh event object and correlates root-only `@xstate.transition` inspection receipts by event identity, returning `Applied` only for a fresh resulting snapshot and a typed `TransitionRejected`, `ActorStopped`, `EventDecodeRejected` or triggered decision error otherwise; `sendAndAwait` plus pre-send `getSnapshot()` comparison is forbidden because it acknowledges ignored events and races interleaved work.
- R7. Machine construction, spawning and restoration preserve the full Effect service-requirement union from invoked work, background work and rejection handlers plus `Scope`, with `R` captured invariantly by `runMain`, `runUntilFinal`, spawn and restore rather than defaulted or widened to `unknown`/`any`; `runUntilFinal` requires a declared final state without claiming guard-dependent reachability, and a runner may not widen an accumulated requirement to `never` or hide provisioning inside a machine callback.
- R8. Each controlled interaction is read, decode, decide and write: external tasks gather raw facts or perform writes, Schema owns declarative decode and encode, and only a branded pure decision returns a closed transition directive. An arithmetic short-circuit on nonpositive remaining time is permitted inside `Machine.read.run`; branching on a response payload, domain `_tag` or span content remains forbidden there. Canonical Schema codecs own supported JSON and other wire payload conversions at invocation and external domain boundaries; `Machine.read` does not hand-roll `JSON.parse`/`JSON.stringify` plus decode. External tasks do not decode, invoke a decision or select transition targets; non-blocking notifications return `Effect<void, never, BgR>`, and structural call-edge lint refuses decision fusion, ambient I/O, time, randomness, execution and mid-pipeline provisioning inside their respective callbacks.
- R9. Snapshot restoration accepts external `unknown`, then performs native-codec decode, explicit identity/version checks and state/context validation before actor creation; no public or constructible snapshot brand is exported. Any historical migration is explicit and outside decode. The outer `SnapshotWire.machineId`/`version` and the native snapshot's embedded machine identity/version must each agree with one another and with the machine definition; any disagreement returns `SnapshotVersionMismatchError`. Restore's `SealedMachine` parameter invariantly supplies the actual `States` context-schema record type and its decoded `StateContextUnion<States>`; runtime preconditions validate the corresponding decoded state and context rather than a hash or opaque string token. `ControlledActor.snapshot` is `Effect<SnapshotWire, Schema.SchemaError, never>`, where `SnapshotWire` is `{ readonly machineId: string; readonly version: number; readonly snapshot: unknown }`; `snapshot` is the native XState encoded snapshot payload validated by the native codec and contains no vendored type in the owned declaration. `Machine.restore(machine, rawSnapshot: unknown)` returns `Effect<ControlledActor, SnapshotDecodeError | SnapshotVersionMismatchError, R | Scope.Scope>` and completes all validation before creating the controlled actor; it never exposes a raw XState actor. `SnapshotVersionMismatchError` is a `Schema.TaggedError` with `{ expectedMachineId: string; actualMachineId: string; expectedVersion: number; actualVersion: number }`. Canonical Schema codecs may own state/context payload representations inside that envelope but do not replace the native XState envelope, machine identity, metadata or version checks; the codec alone is insufficient because it does not compare machine versions, and no constructible brand is exported.
- R10. Mutating invoked tasks require a non-parameterized branded `IdempotencyKey` produced by a pure context selector, read-only tasks declare that role explicitly, and neither role claims the compiler proves selector determinism, honest role labels or remote deduplication.
- R11. Invalid external events, malformed snapshots, refused transitions and stopped actors have distinct tagged outcomes. A malformed snapshot envelope or payload returns `SnapshotDecodeError`, a `Schema.TaggedError` with `{ machineId: string; issue: Schema.SchemaError }`, where `issue` is an in-memory `Schema.instanceOf(Schema.SchemaError)` property and the error is not a wire-round-tripping payload; unexpected defects remain defects. `Machine.define` requires one machine-wide `onRejected` handler whose input is `{ readonly _tag: "LateTaskRejection" | "LateTimerRejection"; readonly name: string; readonly state: string; readonly cause: unknown }` and whose result is `Effect<void, never, RejectedR>`; every late task or timer rejection reaches that handler, with no optional default or per-state duplication. A late successful completion is discarded, a late failure reaches `onRejected`, and neither may emit a transition after its state exits or its actor stops. `RejectedR` contains services only, never `Scope`; the actor runtime supplies `Scope` separately as R7 specifies.

**Existing consumers**

- R32. Every other workspace package stays as it is on `main`. `trace-spec` and `differential-spec` depend on the published `@systemfsoftware/effect-cell-types` `^12.2.7` from npm instead of `workspace:^`, so the breaking change here reaches them only when they choose to upgrade.

**Cell-types**

- R15. `Workflow.make` remains an optional pure leaf-decision helper for standalone code but is mandatory at every machine decision slot. Its machine-facing call is `Workflow.make({ command, decision, error, decide })`, accepting an ordinary command Schema, correlated transition-directive Schema and error Schema without instrumentation maps, `EncodingServices` restrictions or consumer-declared decision-family `Symbol.for` brands; command `DecodingServices` remains `never` because the synchronous `.decide` property has no service-requirement channel. `Transition.directiveSchema` supplies the family identity internally while the existing decision laws remain enforced. The input `decide` callback is the pure function returning `Result.Result<TransitionDirective, DecisionError>` whose concrete return supplies error inference. The call returns an object branded by a module-private `WorkflowTypeId`, with `decide: (command) => Result.Result<TransitionDirective, DecisionError>`, not a bare callable; exporting that brand would let callers forge the object without passing the construction laws. Single-outcome transition mappings are plain total functions rather than artificial decisions, and `CONCEPTS.md` reflects the narrower contract.
- R18. The migrated actor closes with its owning scope, restores Schema-serializable state, context and timer deadlines through the controlled snapshot path, and treats remote reads as replay-safe read-only work.

**Verification**

- R19. Every statically closed illegal state has exactly one negative tstyche assertion under `packages/effect-machine/test-types/`, using ability matchers for rejected invocations with a neighboring positive control, assignability only for variance and input positions, and exact `.type.toBe` output assertions covering every published channel, with each negative proven red when its guarded type is relaxed.
- R20. Runtime proof is limited to behavior types cannot establish: real-beta inspector correlation under interleaved timers, child events and queued sends, self-transition receipts, actual guard outcomes, TestClock remaining deadlines, snapshot corruption and version mismatch, scope disposal, late events, defect preservation and exact-key replay against real local oracles with no driver mocks. Source-read transport and incomplete-read failures, plus controlled Schema decode failures, select `Failed` through the declared `onTaskError` mapping, whose input is the task error unioned with `Schema.SchemaError` when decode is present; its finalizer returns that typed error through the actor's `Effect` error channel rather than an arbitrary `onDone` branch.
- R22. Public machine types use one `Options` generic per state with a separate builder callback, mapped state/context unions, `const` generics, `NoInfer`, `Exclude` and non-distributive final-state checks, with no independently defaulted callback generics, type-level reachability solver or static current-state token. Public declarations and their generic constraints use `unknown` or explicit type parameters instead of `any`. Builder-side `KeyedResult` and entry tuples accumulate services and errors through mapped generics over concrete entries, never through a single `unknown` upper bound; `R` invariance applies at `SealedMachine`, spawn, restore and runner boundaries rather than the builder extraction surface.
- R24. The workspace moves to TypeScript 7.1.2 and tstyche 8.0.0 on Node 24.11 or later, removes the `tstyche-typescript` TypeScript 6 package and every `TSTYCHE_TYPESCRIPT_MODULE` workaround, and uses `TSTYCHE_TYPESCRIPT_SPECIFIER` only for an intentionally selected alternate compiler.
- R25. Construction uses the direct checked form `Machine.finalize(Machine.wire(Machine.define(...), wiring), handlers)`: curried `wire` and `finalize` are not published because TypeScript cannot flow a later draft's state types backward into an earlier callback literal. `define` takes `{ id, version, input, states, initial, final, events, context, onRejected }`, where `version` is numeric, `input` is the exact input Schema, `states` is one unified record of context schemas, `final` is a readonly array of terminal state keys, `events` is a record of event schemas, and `onRejected` is the machine-wide handler; `context(input)` binds to the declared `initial` state's context. `wire` takes a record keyed exactly by active state whose values are zero-argument callbacks returning `KeyedResult<State, R, DecisionErr, OnDecisionErr>`; no decoded state context exists before spawn, so wire callbacks receive none and entry callbacks receive the active context at execution. `wire` rejects final or unknown keys, and does not leak configuration-only requirements into the machine's `R`. `KeyedResult` is opaque publicly and exposes only those four inferred channels; per-entry tuple representation is internal and non-normative. `Machine.read` takes `{ run: (context) => Effect<Raw, E, R>, decode?: Schema, decide: Workflow.make, onTaskError?: (error, context) => TransitionDirective }`; `Machine.mutate` takes `{ idempotencyKey: (context) => IdempotencyKey, run: (context, idempotencyKey) => Effect<Value, E, R>, onDone: (value, context) => TransitionDirective, onTaskError?: (error, context) => TransitionDirective }`; `Machine.notify` takes `{ run: (context) => Effect<void, never, R> }`; and `Machine.on(eventKey, { decide: Workflow.make })` wires a declared external event. The read constructor itself declares the read-only role; mutating work exists only through `Machine.mutate`. `Machine.after` takes `{ name, at: (context) => absoluteTimestampMillis }` and exactly one of `to: (context) => TransitionDirective` or `decide: Workflow.make`; its `decide` command is the active state's context, with no synthetic timer event. A read decision's command is `{ context, value }` after controlled decode, and a `Machine.on` decision's command is `{ context, event }`. `Machine.entries(...)` composes one to six entries, and nests for more, into one `KeyedResult`, including both competing `Waiting` timers; there are no `state.*` builder methods. The exact-key type encoding and its diagnostic wording are intentionally non-normative provided AE14 proves both extra-key refusal and preserved contextual helper inference. `finalize` requires every terminal handler and derives `Out` and terminal `FinalErr` from the concrete handler returns rather than `unknown`; the `SealedMachine` then exposes merged runner `Err = FinalErr | DecisionErr` plus separately inferred `OnDecisionErr` used only by `ControlledActor.send`; both are computed from the wiring, with no user-supplied decision-error argument on `finalize`. Terminal handlers are synchronous total functions returning Effect 4 `Result.Result<Out, FinalErr>`, never `Effect`. Only `finalize` mints the private `SealedMachine` brand. Invocation overloads require `onTaskError` whenever task `E` is non-`never` or declarative decode is present, receiving `E | Schema.SchemaError` in the latter case; only an infallible task with no decode may omit it.
- R26. `Transition.to(target, context)` is a standalone polymorphic constructor relying strictly on call-site contextual return typing from the consuming wire/decision schema, with no machine-bound overload; an intermediate variable must be explicitly typed as the corresponding `TransitionDirective`. It constructs a directive whose encoded shape is `{ readonly _tag: target, readonly context: context }`. `Transition.directiveSchema(stateSchemas)` takes the unified state context-schema record and returns one Effect 4 `Schema.Schema<TransitionDirective<State, Context>, EncodedDirective>`, where `EncodedDirective` is the mapped union `{ readonly _tag: K; readonly context: Schema.Schema.Encoded<States[K]> }` for `K extends keyof States`. Per-target constructors and decoders attach a module-private unique-symbol brand as a non-enumerable property on decoded directives, preserving target/context correlation without relying on spreadable brand fields; a plain `Schema.Union` generated from object keys is not an implementation; the union's members must be the per-target branded transformations. Canonical codec derivation supplies neither that brand/correlation nor snapshot machine/version validation. Every machine-facing decision returns Effect 4 `Result.Result<TransitionDirective, DecisionError>` consistently: success supplies the directive, while failure completes the controlled actor through its typed `Err` channel without a transition and without routing through the late-rejection `onRejected` handler. The first decision failure stops the actor immediately; only the send whose own `Machine.on` decision failed returns that `DecisionError`, while every concurrent, queued or subsequent send returns `ActorStopped`. `awaitFinal`, `runUntilFinal` and `runMain` expose the first background or triggered decision error. The actor's public error union is the finalizer-inferred `FinalErr` plus every decision's `DecisionError`; no additional mapping handler is required. Single-outcome task-to-transition mappings outside the decision boundary are plain total functions. The R15 simplification lands before its first consumer.
- R27. `ControlledActor.awaitFinal` is `Effect<Out, Err, never>` and is the public observation channel for background read/timer decision failures as well as ordinary terminal outcomes. `Machine.runUntilFinal(machine, input)` is `Machine.spawn(machine, input)` followed by `awaitFinal`, preserving spawn's `R | Scope.Scope` and input `Schema.SchemaError`. `Machine.runMain(machine, { input, layer })` and `Machine.runUntilFinal(machine, input)` accept only `SealedMachine`, validate exact input, and type the `runMain` options field directly as `layer: Layer<Exclude<R, Scope.Scope>, never, never>` so a partial layer produces an assignability diagnostic naming the missing service; a conditional rest-tuple proof and its arity-only `TS2554` are forbidden. The direct field's type owns missing/partial service refusal, residual-input and construction-error refusal, `Layer<unknown>` refusal and known-superset acceptance. R28's structural checks own `Layer.Any`, `Layer<any>`, cast and suppression bypasses because `any` is assignable through the bare field type. `Machine.spawn`, `Machine.restore`, `Machine.runUntilFinal` and `Machine.runMain` are exported only as members of the `Machine` namespace object, with no duplicate standalone root aliases. `Machine.spawn(machine, input)` returns `Effect<ControlledActor, Schema.SchemaError, R | Scope.Scope>` after exact input decoding. `runMain` returns `Promise<Out>` with `Effect.runPromise` rejection semantics for `Err`, `Schema.SchemaError` and defects and discharges `Scope` only at that boundary; `runUntilFinal` returns `Effect<Out, Err | Schema.SchemaError, R | Scope.Scope>` for ordinary Effect composition, where `Err` includes finalizer and decision errors. Draft, wired, raw `Effect` and raw `Workflow` values are refused. A controlled-program graph starts at each resolved `Machine.define`, `runMain` or `runUntilFinal` reference and includes its transitive import closure across workspace package boundaries and barrel re-exports, following static imports and literal dynamic imports. An unresolvable dynamic import in an enrolled production source is a violation rather than a reason to truncate the graph. Every runtime execution call in production sources in that graph is an enrolled entrypoint and must use the controlled runner, so direct `Effect.run*`, alternate runtime runners and plain Effect loops are rejected there. Test sources may use ordinary Effect test helpers but may not bypass the controlled actor under test. Unrelated modules and one-shot linear Effects outside that graph need not adopt XState.
- R30. `Schema.toType` and `Schema.toEncoded` may derive type-side and wire-side views of one canonical schema, but consumers must account for their discarding the opposite transformation path rather than treating them as safe state narrowing or migration. Per-state contexts remain closed tagged schemas with their own invariants. Low-level Schema AST, custom getter and one-way transformation machinery belongs in shared core packages, not consumer workflow decisions; opaque declarations require an explicit canonical-codec annotation rather than an assumed JSON representation.

```mermaid
flowchart LR
  Author[Workflow author] --> API[Owned effect-machine API]
  Root[Composition root] --> API
  API --> Bridge[Private vendor bridge]
  Bridge --> XState[Vendored XState runtime]
  API --> Decision[Pure leaf decision]
  XState --> Resource[Effect service and external resource]
```

### Conformance Matrix

This matrix is an index to the owning requirements, not a second statement of their rules.

| Bypass or illegal state                   | Earliest refusing mechanism                                  | Covers           |
| ----------------------------------------- | ------------------------------------------------------------ | ---------------- |
| Raw or foreign snapshot                   | Invariant brand, native decode and explicit version check    | R9, R19, R20     |
| Missing service or scope                  | Invariant `R`, direct options-layer constraint and tstyche   | R7, R19, R27     |
| Invalid state, event or target definition | Mapped unions, exact keys and `NoInfer`                      | R4, R5, R19, R22 |
| Silent or raced send                      | Inspector event correlation and snapshot identity            | R6, R20          |
| Mutating task without stable identity     | Pure branded key selector                                    | R10, R19         |
| Raw beta import                           | Package isolation plus the single-bridge lint ban            | R1, R2           |
| Partial or unfinalized machine            | Typestate chain and private `SealedMachine` brand            | R25, R27         |
| Wrong initial or wired state context      | Initial-keyed context and exact active-state `wire` map      | R25              |
| Missing task-error answer                 | Non-`never` task-error invocation overload                   | R25              |
| Unknown final output or error             | Concrete terminal-handler return inference                   | R25              |
| Directive correlation erased by Schema    | Per-target branded constructors and decoders                 | R26              |
| Alternate controlled-program entrypoint   | `runMain` accepts only a finalized machine                   | R27              |
| Codec confused with snapshot validation   | Native envelope, owned version guard and directive brand     | R9, R26          |
| Projection erases a required transform    | Explicit type/wire views plus Schema round-trip laws         | R30              |
| Declaration or manifest leak              | API Extractor, attw and packed-tarball checks                | R3               |
| Mocked runtime proof                      | Existing no-driver-mocks discipline and real local resources | R20              |

### Key Flows

- F1. **Define and start a controlled machine**
  - **Actors:** A1, A2
  - **Steps:** A1 declares schemas and transitions once; A2 provides services and a scope; the owned API decodes input and starts the native actor.
  - **Outcome:** The actor cannot start with an invalid input, missing service requirement or unowned lifetime.
  - **Covers R2, R4, R5, R7.**

- F2. **Send an event**
  - **Actors:** A1, A2
  - **Steps:** External data decodes into a fresh event object; the actor processes it; the API correlates its root-only inspection receipt and compares the previous and resulting snapshot identities for that same event.
  - **Outcome:** A handled event returns `Applied`, including a self-transition; an ignored event returns `TransitionRejected` with the current state and event.
  - **Covers R6, R11.**

- F3. **Restore and replay**
  - **Actors:** A1, A2, A3
  - **Steps:** The native codec decodes a snapshot; the API checks its machine version against the definition before branding it; restoration resumes state and deadlines; an invoked task restarts with its declared execution policy.
  - **Outcome:** Wrong snapshots fail closed, read-only work converges safely, and a mutating task carries the same operation identity into the real resource.
  - **Covers R9, R10, R18, R20.**

### Acceptance Examples

- AE1. **A legitimate self-transition is applied**
  - **Given:** An active state handles `RETRY` and updates its attempt counter without changing state tags.
  - **When:** The actor sends `RETRY` and receives a fresh snapshot.
  - **Then:** The result is `Applied`, not `TransitionRejected`.
  - **Covers R6, R20.**

- AE2. **An ignored event stays rejected when other work interleaves**
  - **Given:** An actor is in a state that does not handle `APPROVE`, and a timer, child event or queued send produces another transition around the same send.
  - **When:** The root inspection receipt for the fresh `APPROVE` object preserves its previous snapshot identity while other receipts produce fresh snapshots.
  - **Then:** The caller receives `TransitionRejected`, only the interleaved handled event can return `Applied`, and no pre-send snapshot race changes either outcome.
  - **Covers R6, R11, R20.**

- AE3. **A required service cannot disappear**
  - **Given:** A machine's invoked read requires an HTTP client.
  - **When:** Type assertions remove that requirement from the spawn or final-run effect.
  - **Then:** The replacement type is not assignable, and executing without the client fails at typecheck rather than in a runtime test.
  - **Covers R7, R19.**

- AE4. **A snapshot cannot cross machine or version boundaries**
  - **Given:** A snapshot decoded for machine `alpha` at version `1`.
  - **When:** It is offered to machine `beta`, version `2`, raw JSON or corrupt state/context data.
  - **Then:** The wrong typed snapshot is rejected at compile time, and malformed external data returns a tagged decode failure.
  - **Covers R9, R19, R20.**

- AE5. **A replayed mutation commits once**
  - **Given:** A mutating task has committed through a real local oracle with an idempotency key but has not published completion.
  - **When:** A snapshot restores and restarts the task.
  - **Then:** The task presents the same key, the oracle mutation count remains one, and the machine converges to its expected terminal state.
  - **Covers R10, R18, R20.**

- AE8. **Scope closure interrupts in-flight work**
  - **Given:** An actor has an invoked read pending against a real loopback socket.
  - **When:** Its owning scope closes.
  - **Then:** The read is interrupted, descriptors are released, and a later send returns the stopped-actor outcome.
  - **Covers R7, R11, R18, R20.**

- AE9. **A raw beta import cannot hide behind syntax**
  - **Given:** A module of the package uses an aliased type import, a re-export, a dynamic import or a relative path into `repos/`.
  - **When:** The package's lint runs outside the private bridge.
  - **Then:** Each form is rejected, while the bridge's explicit owned annotations remain valid.
  - **Covers R2.**

- AE11. **A declaration leak fails packaging**
  - **Given:** A public declaration references a vendored type or the packed manifest declares a beta dependency.
  - **When:** API, resolution and packed-tarball checks run.
  - **Then:** The package fails before publication, and removing the leak restores a clean result.
  - **Covers R3.**

- AE12. **The native codec cannot admit a wrong machine version**
  - **Given:** A structurally valid snapshot for the correct machine identity whose snapshot machine version differs from the definition.
  - **When:** Native decode succeeds and the owned restoration boundary evaluates it.
  - **Then:** Restoration returns `SnapshotVersionMismatchError` before any actor starts unless an explicit migration converted the snapshot first.
  - **Covers R9, R11, R20.**

- AE13. **Partial construction cannot execute**
  - **Given:** A draft, a wired-but-unfinalized machine, a raw Effect and a raw Workflow.
  - **When:** Any is offered to the controlled production runner.
  - **Then:** Each is refused at typecheck, while the finalized machine with exact input and complete layer compiles.
  - **Covers R25, R27.**

- AE14. **Construction preserves inference without admitting extra states**
  - **Given:** An initial `Polling` context that differs from `Waiting`, a `wire` entry for a terminal state, and unannotated terminal handlers.
  - **When:** The machine is defined, wired and finalized.
  - **Then:** The wrong initial context and extra wire key are refused, `Machine.after` retains contextual inference, and final `Out`/`Err` are the concrete handler results rather than `unknown`.
  - **Covers R25.**

- AE15. **A fallible task cannot omit its error answer**
  - **Given:** Two tasks whose error channels are `TransportError` and `never`.
  - **When:** Both are wired without `onTaskError`.
  - **Then:** The fallible task is refused and the infallible task remains valid without losing the accumulated service union.
  - **Covers R7, R25.**

- AE16. **Directive decoding cannot erase its target/context correlation**
  - **Given:** A transition directive for `Settled` encoded with another state's context or a raw object offered as an already branded directive.
  - **When:** The directive schema decodes or the branded value is consumed.
  - **Then:** The wrong context and unbranded object are refused, while the valid target retains its private brand and exact context type.
  - **Covers R9, R26.**

- AE18. **A missing service is named**
  - **Given:** A finalized machine whose layer omits a required service.
  - **When:** `Machine.runMain` is typechecked.
  - **Then:** The diagnostic names the missing service rather than only `TS2554`.
  - **Covers R27.**

- AE19. **Service closure survives covariance and over-claiming attempts**
  - **Given:** A machine requiring `HttpClient | Telemetry`, a partial layer, a residual-input or construction-error layer, an over-claiming `Layer<unknown>`/`Layer<any>`, and a known layer providing those services plus another service.
  - **When:** Each is offered to the options-layer runner and the machine is also offered at a widened `R = unknown` instantiation.
  - **Then:** Every missing, residual, erroring or over-claiming case is rejected, the partial-layer diagnostic names `Telemetry`, the known superset remains accepted with no residual requirement, and invariant `R` prevents the widened machine assignment.
  - **Covers R7, R27.**

- AE20. **A payload codec cannot impersonate snapshot or directive validation**
  - **Given:** A domain schema with an explicit canonical JSON representation, an opaque declaration without one, and a correctly encoded payload for the wrong snapshot version or transition target.
  - **When:** Invocation decode and snapshot/directive restoration run.
  - **Then:** The annotated payload round-trips through the existing schema laws, the unannotated opaque declaration fails rather than inventing JSON, and the wrong version or target is still rejected by the owned machine guards and brands.
  - **Covers R8, R9, R26, R30.**

## Planning Contract

### Implementation Units

- U1. **Pin the runtime and establish the owned package**
  - **Depends on:** None.
  - **Files:** `subtrees.toml`; `repos/xstate/`; `packages/effect-machine/package.json`; `packages/effect-machine/tsdown.config.ts`; `packages/effect-machine/src/mod.ts`; `packages/effect-machine/src/internal/vendor-bridge.ts`; `.changeset/controlled-effect-machine.md`.
  - **Approach:** Vendor one recorded XState/`@xstate/effect` beta revision through the repository subtree mechanism, keep it outside workspace lint and review coverage, and permit imports only through the private bridge. Configure the new core package's build, API, resolution and tarball checks. Ship the new package's initial changeset with consumer-observable release text.
  - **Verification:** The subtree integrity check refuses a local edit; the package build and packed-manifest checks expose no vendored dependency or type.

- U2. **Implement pure decisions, directives and typed construction**
  - **Depends on:** U1.
  - **Files:** `packages/effect-cell-types/src/Workflow.ts`; `packages/effect-cell-types/test-types/`; `.changeset/narrow-workflow-make.md`; `packages/effect-machine/src/Transition.ts`; `packages/effect-machine/src/Machine.ts`; `packages/effect-machine/src/IdempotencyKey.ts`; `packages/effect-machine/test-types/`.
  - **Approach:** Narrow `Workflow.make` to the R15 decision object, then implement the R25 builder and R26 correlated directive schemas. Delete Cell, Blueprint, Handle, Sandwich and their type-only surface tests and fixtures; Workflow is the package's sole remaining contract and reads no class instrumentation metadata. Preserve exact state/context inference, concrete terminal outputs and inferred error channels; only `finalize` mints `SealedMachine`. Ship the `effect-cell-types` changeset with consumer-observable REPO-R2 release intent for the narrowed `Workflow.make` contract and deleted abstractions.
  - **Verification:** U2's tstyche corpus covers AE3, AE13–AE16 and AE19's machine/layer types, with each negative proven red by relaxing its guard and neighboring positive controls retained.

- U3. **Implement actor execution, restoration and runners**
  - **Depends on:** U2.
  - **Files:** `packages/effect-machine/src/ControlledActor.ts`; `packages/effect-machine/src/Snapshot.ts`; `packages/effect-machine/src/Runner.ts`; `packages/effect-machine/src/internal/vendor-bridge.ts`; `packages/effect-machine/src/Machine.test.ts`.
  - **Approach:** Implement event decoding and inspector correlation, `awaitFinal`, scope ownership, native snapshot restoration with both identity checks, replay keys, late-outcome handling, `spawn`, `restore`, `runUntilFinal` and `runMain` against the real vendored runtime.
  - **Verification:** Real-runtime tests cover AE1–AE5, AE8, AE12 and AE20, including competing events/timers, first-error ordering, late success/failure, corrupt snapshots and scope disposal. `test:types`, `test`, `build`, API Extractor and `attw` pass.

- U4. **Keep existing consumers on the published version**
  - **Depends on:** None.
  - **Files:** `packages/trace/trace-spec/package.json`; `packages/sim/differential-spec/package.json`; `pnpm-lock.yaml`.
  - **Approach:** Replace `workspace:^` with `^12.2.7` for `@systemfsoftware/effect-cell-types`. Change nothing else in either package.
  - **Verification:** The lockfile resolves `12.2.7` from the registry for both, and both packages typecheck, lint and pass their tests with sources unchanged.

### Verification Contract

Run the narrow package checks while each unit lands, then this final sequence after the last edit:

```bash
pnpm --filter @systemfsoftware/effect-cell-types typecheck
pnpm --filter @systemfsoftware/effect-cell-types test:types
pnpm --filter @systemfsoftware/effect-cell-types test
pnpm --filter @systemfsoftware/effect-cell-types build
pnpm --filter @systemfsoftware/effect-machine typecheck
pnpm --filter @systemfsoftware/effect-machine test:types
pnpm --filter @systemfsoftware/effect-machine test
pnpm --filter @systemfsoftware/effect-machine build
pnpm --filter @systemfsoftware/effect-machine attw
pnpm --filter @systemfsoftware/trace-spec typecheck
pnpm --filter @systemfsoftware/trace-spec test
pnpm --filter @systemfsoftware/differential-spec typecheck
pnpm --filter @systemfsoftware/differential-spec test
pnpm check:local
```

Open the ordinary PR only with its unit's code and changeset, then watch its Mergify queue draft with `gh pr checks <draft> --watch --fail-fast`. A green targeted run does not replace `pnpm check:local`, and an ordinary PR's checks do not replace the queue draft.

### Success Criteria

- Public package declarations contain no vendored XState names or paths, and no consumer imports the vendored tree directly (R1–R3).
- Every tstyche assertion runs on the same TypeScript 7.1 compiler as production, passes without `any`, `as` or bare `@ts-expect-error`, and fails when its guarded type is removed (R19, R24).
- No file outside `effect-machine` and `effect-cell-types` changes in `packages/`, apart from the two npm dependency lines (R32).
- Draft, wired and raw-Effect execution, wrong initial contexts, extra wire states, missing task-error handlers, unknown final outputs, covariant-`R` erasure, partial/residual/erroring layers and `unknown`/`any` layer claims all have positive controls and red-before negative type assertions; the direct options-layer diagnostic names the missing requirement and a known service superset remains valid (R25–R27).
- Canonical payload codecs round-trip through existing schema laws without replacing snapshot version or directive identity checks, and no consumer workflow imports low-level Schema AST/getter machinery (R8, R9, R26, R30).
- `effect-machine` and `effect-cell-types` pass their targeted typecheck, type assertions, test, build, API and package-shape checks after the last edit (R1–R30).
- Each publishable tarball change carries its REPO-R2 changeset intent with consumer-observable release text, and `pnpm check:local` exits 0 after the last edit before the queue draft is watched to green.

### Definition of Done

- U1–U4 are implemented with no stubs, alternate runtime or compatibility facade.
- Every acceptance example passes through the mechanisms named by their owning requirements; type assertions cover statically closed states and runtime tests use the real vendored beta and real local resources.
- No vendored name, path or type reaches the owned package's declarations or manifest.
- Every affected publishable package has its changeset, `pnpm check:local` is green after the final edit, and the relevant Mergify queue draft is green before merge.

### Scope Boundaries

- Migrating `RemoteObservation` or any other workflow, and changing lint rules or mutation selection, is separate work.
- One-shot linear calculations and ordinary Effect programs are not required to adopt XState; the controlled runner closure applies only to enrolled stateful production programs, not to every library or executable in the workspace.
- A durable outbox, cross-command ACID guarantees and Store Unit of Work redesign remain separate work because XState does not provide them.
- Production snapshot migration is not claimed.
- No second actor runtime, compatibility facade, bespoke compiler, statechart DSL, generated source or checked-in discovery manifest is in scope.
- `effect-cell-types` is not deleted; its pure leaf-decision role is narrowed rather than expanded into orchestration.

### Dependencies / Assumptions

- The vendored revision preserves the source-verified guarantees: root inspection receipts retain originating event identity, handled events produce fresh snapshots, delayed transitions use Effect's `Clock`, restoration restarts running Effects, and the native codec validates machine identity and snapshot metadata but not machine-version equality.
- The fixed beta revision and its matching XState runtime are recorded by the vendoring mechanism rather than tracked through a floating branch.
- Effect's existing `R` and `Scope` channels remain the enforcement mechanisms; the wrapper preserves them invariantly rather than introducing parallel runtime checks. Brands and types do not defend deliberate casts or suppressions; directive brands are non-enumerable so object spread does not copy them. The controlled structural gate is an adoption boundary rather than a security boundary.
- External mutating resources used for replay proof enforce idempotency by operation key in a real local oracle; the type system does not supply that guarantee.

### Sources / Research

- [XState Effect quick start](https://stately.ai/docs/xstate/v6/effect/quick-start) — machine model, Effect services, timers and scoped actors.
- [XState Effect actors](https://stately.ai/docs/xstate/v6/effect/actors) — snapshot restoration, deadlines and task restart semantics.
- [XState Effect schemas and actions](https://stately.ai/docs/xstate/v6/effect/schemas-and-actions) — native Schema declarations and invoked versus background work.
- [XState core transition identity](https://github.com/statelyai/xstate/blob/next/packages/core/src/stateUtils.ts#L2391-L2440) — handled events always yield a fresh snapshot, while identity identifies an ignored event.
- [Native snapshot codec](https://github.com/statelyai/xstate/blob/next/packages/xstate-effect/src/persistence.ts) — machine identity, transport validation, Schema ownership and explicit migration boundary.
- `repos/effect/packages/effect/SCHEMA.md:4961-5116` — canonical codec derivation, explicit annotations and transformation execution boundary.
- `repos/effect/packages/effect/src/Schema.ts:2556-2660` — `toType` and `toEncoded` projections discard the opposite transformation path.
- `repos/effect/packages/effect/src/SchemaGetter.ts:404-475` — explicit forbidden-direction support for shared one-way schema machinery.
- `packages/trace/trace-spec/src/RemoteObservation.ts` — the hand-rolled polling shell that motivates the package.
- `repos/effect/packages/effect/src/Effect.ts` — verified `Effect<out A, out E, out R>` and `runPromise` requirement closure.
- `STRATEGY.md` — deterministic compiler, lint, Schema and mutation mechanisms remain the governing target. (pack: planning, cite-the-target-state.md)
