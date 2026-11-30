---
title: Cell Endgame - Plan
type: feat
date: 2026-11-30
topic: cell-endgame
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Cell Endgame - Plan

## Goal Capsule

- **Objective:** A domain decision in a consuming application cannot reach production unless it is pure, replayable from production records, and judged by checks its author cannot edit. This holds when the author and the merger are both agents.
- **Means:** One pure machine primitive, run by sealed hosts inside a capability-free sandbox, verified by an evaluator that lives outside the repository it judges.
- **Product authority:** The repository owner. This document defines the end state. It is not a migration plan, and today's packages, rule packs and lint rules are subjects under test, not constraints.
- **Open blockers:** R28 and R29 change who may merge and bypass. Standing practice lets agents merge without human approval and bypass with admin rights, so both need an owner ruling. They block only the evaluator-integrity area.

---

## Product Contract

### Summary

The cell becomes a pure, versioned state machine that only a host can run.
Hosts own storage, effects, timers and telemetry, and execute every step in a sandbox that has no clock, randomness or network.
Checks stop identifying decisions by file name, and the evaluator moves out of reach of the pull request it judges.

### Problem Frame

Today a cell is one stateless pass. Loops, timers, sockets and stored state live outside it, in shell code that no cell check sees.

The checks that do exist scope themselves by file suffix. A lint rule sees one file and cannot follow an import, so a suffix is the only way to make purity visible across files. `repos/constitution/GRADERS.md` SF-GATE-4 forbids exactly that: graders apply to code "by what it is and does, never its name or file path".

Every static boundary is text an author can edit. A compiler project with no standard library turns `Date.now()`, `fetch` and array mutation into compile errors, and two `declare const` lines in the same file remove those errors again.

The failure observed in consuming applications is omission, not weakening. No check was loosened. Decisions simply stayed in code the checks never looked at.

The evaluator is also editable by the work it judges. The required status check is defined by a workflow in the same repository, lint configuration is a file in the diff, and the identity that merges can bypass the ruleset.

### Key Decisions

- **No file suffix or path identifies a decision.** Suffix scoping contradicts SF-GATE-4 and breaks when logic moves to a helper file. Governs R21.
- **Purity is enforced by execution, not by search.** A sandbox without the capability cannot be defeated by a declaration or a cast. Governs R20.
- **Capabilities are inverted.** Checks stop locating pure code and instead make impure capabilities reachable only through a host that accepts a machine, which removes omission as an option. Governs R22, R23.
- **Durable execution is rejected; virtual actors are adopted.** Replaying an impure generator against an activity journal keeps determinism by convention. Keyed entities with mailboxes and durable timers are reused, not rebuilt. Governs R12.
- **Reads and writes are separate channels.** A one-second idempotent poll must not cost a durable outbox row per tick. Governs R7.
- **Handlers lose the right to interpret results.** The host wraps every port result as a raw observation so the machine makes the decision. Governs R8.
- **The wake is derived from state.** An imperative set or clear can be forgotten; a projection cannot desynchronise. Governs R4.
- **The error channel is removed.** A refusal that must record state was already a success transition, so a second channel prevents nothing. Governs R3.
- **The oracle lives outside the diff.** A check whose expected value or scope sits in the pull request is not a check. Governs R25, R26, R27.
- **Typestate helpers and general hygiene rules leave cell architecture.** They are not about cells. Governs R34.
- **Relational data stays relational.** Turning every aggregate into machine state would rebuild foreign keys and joins in application code, so request cells keep a database transaction. Governs R35, R37.
- **Reads can be batched.** Collecting results one at a time put bookkeeping into state and multiplied result arms. Governs R36.

<!-- ce-section: work-relationships -->

### How This Work Fits Together

This plan covers the end-state contract that every later area cites. The breakdown below is the current understanding, not a committed roadmap.

- Pure core and sandbox runner (R1 to R6, R20, R24). Can proceed independently of the owner ruling on R28 and R29.
  - Enables every other area.
- Evaluator integrity (R25 to R30).
  - Depends on the owner ruling on R28 and R29.
  - Should land early, so later areas are judged under it.
- Simulation host and universal verification (R31, R32).
  - Depends on the pure core.
- Production hosts and the commit protocol (R7 to R19, R35 to R39).
  - Depends on the pure core and shares one protocol test suite with the simulation host.
  - Still to decide: whether the cluster substrate is proven on each consumer's runtime before the host is built on it.
- Consumer rewrites and shadow cutover.
  - Depends on the production hosts.
- Typestate package extraction (R34). Can proceed independently of everything above.

### Actors

- A1. Implementing agent: writes application and library code and opens pull requests.
- A2. Merging agent: reviews, answers reviewer findings and merges.
- A3. Reviewing model: a second model that reviews a diff.
- A4. Repository owner: the only human; holds the decisions in R29.
- A5. Host runtime: runs machines, commits state, dispatches effects.
- A6. External evaluator: checks owned by a repository other than the one being judged.

### Requirements

**Decision core**

- R1. Every domain decision is a pure, total step over decoded inputs that maps state, input and the current time to the next state, a reply, commands and queries. A stateless decision is the same primitive with no state.
- R2. Application code cannot call a step. Only a host can run one.
- R3. A refusal is a variant of the reply. There is no separate error channel.
- R4. The next wake time is a pure function of state, and a machine may declare terminal states. A step cannot set or clear a timer.
- R5. A decision that needs another decision's answer calls it through the context the host provides, so the call appears in the enclosing trace.
- R6. A closed union is matched with a matcher that has no fallback arm.

**Effects and observations**

- R7. Outputs split into commands, which mutate the outside world and are durable, and queries, which only read and are never persisted. A mutating port cannot be invoked without a token that only the host's dispatcher mints.
- R8. The host applies timeouts and wraps every port result as a raw typed observation (succeeded, timed out or failed) that re-enters the machine as input. An adapter carries no domain branching, fallback, retry or timeout.
- R9. A push-only view, such as socket fan-out, is a read-only subscriber that runs after commit and holds no write capability.

**Hosting and the commit protocol**

- R10. One step commits the new state, its journal row and its outbox rows in a single local transaction. An undecodable input or a failed store write changes neither state nor wake.
- R11. Commands dispatch after commit, in order, each with a deterministic effect ID. Delivery is at least once, and a permanent failure returns as an observation without blocking later commands.
- R12. The same compiled machine runs on three hosts: one on Effect cluster entities for SQLite and Postgres, one on Durable Objects, and one in the simulator. One protocol test suite covers all three.
- R13. A wake is never lost to a host failure. A host that fails while handling a wake re-arms it and does not rely on a bounded platform retry.
- R14. Each key has one writer, and inputs that arrive while effects drain are processed in arrival order. Cells message each other outbox to inbox, deduplicated by effect ID, with no two-phase commit.
- R15. Sockets, child processes, model calls and scheduled jobs attach as ports. The machine owns lifecycle, backoff, budgets and policy; the adapter owns transport only, and application code contains no loop or schedule of its own.

**Record, replay and evolution**

- R16. Stored state is the operational truth. An input journal is written in the same transaction for every cell whose incidents must be replayable, and high-frequency ephemeral cells may sample or skip it.
- R17. An incident replays from production records with no hand-written fixture, comparing state and outbox hashes at every version.
- R18. A new machine version can run in shadow against live inputs. It dispatches nothing, and every divergence from the primary is recorded.
- R19. State carries a version and pure upcasters, and input and command unions change by expand and contract. CI compares schemas against the base branch and runs each upcaster over generated base-branch states.

**Purity by construction**

- R20. Every step executes, in production and in CI, inside a sandbox with no clock, randomness, locale, network or host import. Values cross the boundary by copy.
- R21. No file name, suffix or path identifies a decision to any check.
- R22. Stores, write clients, model and tool executors, alarms and the clock are reachable only through a host. Application entrypoints boot only through it.
- R23. A build-graph verifier walks the production entrypoint graph and fails closed. Outside registered adapters a module may import only allowlisted packages and may touch no ambient I/O, and no production module depends on a development or simulation package.
- R24. A machine's state, input and output schemas reject unknown, untyped and unparsed-blob fields.

**Evaluator integrity**

- R25. The oracle for every check comes from outside the pull request's diff: evaluator code and configuration from a separate repository run as an organisation-required workflow, baselines from the base branch, and replay records from append-only storage that CI can only read.
- R26. A pull request changes evaluator or capability surfaces, or judged code, never both. The check is mechanical.
- R27. Exemption counts never rise relative to the base branch. This covers disable comments, suppressed type errors and registered raw adapters.
- R28. No agent identity can bypass a required check.
- R29. Three decisions require a human: a change to the judge or its permissions, a new external capability grant, and promoting a diverging shadow version to live. Every other application pull request merges automatically.
- R30. A reviewing model receives the raw diff, the evaluator's evidence and the task specification, never the author's summary of them.

**Verification**

- R31. The external evaluator discovers every registered machine and property-tests it for determinism, clock-shift invariance, wake monotonicity, terminal absorption and upcaster totality.
- R32. Small control machines are explored exhaustively for reachability and livelock, and the commit and dispatch protocol is tested by enumerating crash points.

**Surface**

- R33. The cell lint surface is two syntax rules, one banning direct tag comparison and one banning a fallback arm on a closed union. Everything else is checked by the compiler, the graph verifier or the sandbox.
- R34. These are removed from the cell library: the callable workflow constructor, the sandwich constructors, the error channel, every combinator that duplicates Effect, and every file suffix and file-topology rule. Typestate helpers move to their own package, and general hygiene rules leave the cell plugin.

**Request cells, gathering and what is kept**

- R35. A stateless request cell runs its store reads, its decision and its same-database writes in one serializable transaction that retries the whole attempt on a serialization failure or deadlock, on Postgres and SQLite. Input decoding and external reads happen before the transaction opens, and outbox rows are written inside it only when the reply carries external commands.
- R36. A step may request a named batch of queries, and the host delivers every result together as one input. Each result stays raw (succeeded, timed out or failed), and a batch that returns after the state has moved on is discarded by version.
- R37. Relational tables, foreign keys, constraints and joins stay authoritative for domain data; machine state is used only for multi-step lifecycles. Each of the two stores ships a law suite that its in-memory fake and its real adapter both pass.
- R38. Every port, store and subscriber is constructed and wired once at the process or Durable Object entrypoint, at host scope.
- R39. The host emits the run span, the duration histogram with its result class, and the failure record. A failure record carries the state version and the command that replays it.

### Key Flows

- F1. One tick
  - **Trigger:** An input, an observation or a wake arrives for a key.
  - **Actors:** A5
  - **Steps:** The host decodes the input, loads and upcasts state, runs the step in the sandbox, and commits state, journal and outbox together. After commit it arms the wake derived from the new state, dispatches commands in order, runs queries, and notifies subscribers. Each result re-enters as an observation.
  - **Covered by:** R1, R4, R7, R8, R10, R11, R20

```mermaid
flowchart TB
  I[Input, observation or wake] --> D{Decodes?}
  D -->|no| X[Reject. State and wake unchanged]
  D -->|yes| S[Step runs in sandbox]
  S --> C[One transaction: state, journal, outbox]
  C --> W[Arm wake derived from state]
  C --> O[Dispatch commands in order with effect ID]
  C --> Q[Run queries, not persisted]
  O --> B[Observation]
  Q --> B
  B --> I
```

- F2. A pull request reaches main
  - **Trigger:** A1 opens a pull request.
  - **Actors:** A1, A2, A3, A4, A6
  - **Steps:** The external evaluator partitions the diff, then runs the compiler, the sandbox build, the graph verifier, the schema comparison and the universal properties. A3 reviews the raw diff. An application-only pull request that passes merges automatically; one that touches the judge, a capability grant or a diverging promotion waits for A4.
  - **Covered by:** R25, R26, R27, R28, R29, R30, R31

- F3. Incident replay
  - **Trigger:** A production cell behaved unexpectedly.
  - **Actors:** A2, A5
  - **Steps:** The nearest checkpoint and the journal rows are fetched from the store or archive, and the same compiled machine replays them in the simulation host. The first version whose hashes differ is the fault.
  - **Covered by:** R16, R17

### Acceptance Examples

- AE1. **Covers R20, R21.** Given a step whose file declares `Date` locally so that it compiles, when the step calls `Date.now()`, then the sandbox throws in CI and in production and nothing is committed.
- AE2. **Covers R8.** Given a cancel request the counterparty answers with items left uncancelled, when the adapter returns, then the machine receives the raw response and decides it is not a success. A timeout arrives as a timed-out observation, never as a boolean.
- AE3. **Covers R10, R11.** Given a crash after commit and before dispatch, when the host restarts, then the pending command is dispatched with the same effect ID and the step is not run again.
- AE4. **Covers R10.** Given an input that fails to decode, when it is delivered, then the caller receives a rejection and state, version and wake are unchanged.
- AE5. **Covers R13.** Given a Durable Object alarm handler that fails more times than the platform retries, when the failures stop, then the wake is still armed.
- AE6. **Covers R4.** Given a state that moves from draining with a deadline to drained, when the step commits, then the timer is cleared with no step code naming a timer.
- AE7. **Covers R7.** Given an adapter registered as a query, when its code attempts a write, then it does not compile because it holds no token.
- AE8. **Covers R19.** Given a pull request that edits a state schema in place without a version bump, when CI runs, then the comparison against the base branch fails.
- AE9. **Covers R26.** Given a pull request that changes both a lint configuration and application code, when CI runs, then it fails before any other check.
- AE10. **Covers R18.** Given a shadow version that produces a different command from the primary, when the tick completes, then only the primary's command is dispatched and a divergence record is stored.
- AE11. **Covers R35.** Given two requests that read the same row and both decide to update it, when they run concurrently, then one commits and the other re-reads and decides again; neither writes from a stale read.
- AE12. **Covers R35.** Given a request cell whose reply carries no external command, when it commits, then no outbox row is written.
- AE13. **Covers R36.** Given a step that requests three reads as one batch and one of them times out, when the batch settles, then the machine receives one input with two succeeded results and one timed-out result.

### Residual Risks

No mechanism in this design closes these. Each is named so that review covers it.

- An adapter for a new external API can declare a wire schema that omits a field before any recorded response exists.
- A domain property test can assert something true and weak. Universal properties are guaranteed; a domain invariant is only as good as its specification.
- A counterparty can ignore the idempotency key. Only a live test against it proves otherwise.
- A reviewing model can miss a semantic business error.
- The rule that keeps adapters free of domain branching is syntactic, so a decision can be laundered through a helper the adapter calls.

### Success Criteria

- Every cheat listed under Alternatives and Threats has a closing mechanism or appears in Residual Risks.
- The sandbox adds less than one millisecond per step on the order path.
- A recorded production incident is reproduced with zero authored fixtures.
- No check in any consuming application's configuration names a file suffix or path.

### Scope Boundaries

- Customer-authored application code that runs on a consumer's platform is out of scope and justifies no design choice here.
- Migration order, first slices and compatibility with today's cell API are out of scope for this contract. Later plans own them.
- Typestate helpers are out of scope beyond their extraction in R34.
- General TypeScript hygiene rules are out of scope.
- The Gherkin spec package and schema auto-discovery are outside cell architecture and unchanged by this contract.

### Alternatives and Threats

Scoping, considered:

| Option                                    | Verdict                   | Deciding failure                                                     |
| ----------------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| File suffix                               | Rejected                  | Violates SF-GATE-4; logic moved to a helper leaves the checked set   |
| Syntax-only rule with no scope            | Rejected                  | Cannot follow an import or tell a decision from an adapter           |
| Type-aware custom lint                    | Rejected                  | The plugin API exposes no type information, and purity is not a type |
| Compiler project with no standard library | Rejected as the guarantee | Two local declarations defeat it                                     |
| Capability inversion plus sandbox         | Adopted                   | Omission and declaration both fail                                   |

Sandbox, considered:

| Option                           | Verdict  | Deciding failure                                                           |
| -------------------------------- | -------- | -------------------------------------------------------------------------- |
| QuickJS compiled to WebAssembly  | Adopted  | Synchronous, so it runs inside a storage transaction; no ambient authority |
| Hardened JavaScript compartments | Rejected | Freezing host intrinsics risks the Effect runtime and database drivers     |
| ShadowRealm                      | Rejected | Unavailable by default and exposes clock and locale                        |
| Separate isolate or worker       | Rejected | Asynchronous messaging cannot run inside a synchronous transaction         |

Host substrate, considered:

| Option                              | Verdict                  | Deciding failure                                                                    |
| ----------------------------------- | ------------------------ | ----------------------------------------------------------------------------------- |
| Effect workflow (durable execution) | Rejected                 | Determinism by convention; refactors break in-flight replay; no shadow diff         |
| Effect cluster entities             | Adopted where they run   | Supplies keyed mailboxes, deduplication and durable timers                          |
| Durable Objects                     | Adopted on that platform | The cluster cannot run there; the platform already gives a single writer and alarms |
| Fully bespoke runtime               | Rejected                 | Rebuilds the two above                                                              |

Threats and what closes each:

| Cheat                                                               | Closed by            |
| ------------------------------------------------------------------- | -------------------- |
| Widen a static boundary with a declaration, cast or disable comment | R20, R27             |
| Edit the evaluator, its configuration or a pinned library           | R25, R26             |
| Leave the decision in shell code                                    | R22, R23             |
| A hollow machine whose adapters decide                              | R8; partly residual  |
| Tautological, skipped or single-run property tests                  | R31; partly residual |
| Regenerate traces or schema snapshots                               | R19, R25             |
| An adapter that ignores its effect ID                               | R7; partly residual  |
| Merge around the gate                                               | R28                  |
| Declare a write as a query or hide it in a subscriber               | R7, R9               |
| Smuggle logic through an untyped state blob                         | R24                  |
| Frame the review through the author's own summary                   | R30; partly residual |

### Dependencies / Assumptions

Measured for this plan, on Node 24 with Effect 4.1.4 and a synchronous QuickJS WebAssembly build:

- A machine using Effect's `Result`, `Match` and `Schema` loads and runs in the sandbox with `Date` deleted, once `TextEncoder` and `TextDecoder` are stubbed and the bundle targets ES2021 syntax.
- A step that reads the clock throws there.
- One step, including decoding state and input, costs about 33 microseconds against 2 natively.
- The bundle takes about 50 milliseconds to load. The sandbox binary is 519 KB, 241 KB compressed, and the machine bundle is 331 KB, 105 KB compressed.

Read from platform documentation:

- A Durable Object's synchronous transaction requires a synchronous callback and SQLite-backed storage.
- A Durable Object alarm is retried at most six times, which is why R13 forbids relying on it.

Assumed and not yet verified:

- The sandbox runs under Bun and under the Workers runtime, inside each one's synchronous transaction.
- Effect's cluster runner works on Bun with SQLite. The module is marked unstable upstream.
- The organisation's plan supports an organisation-required workflow.

### Outstanding Questions

**Resolve Before Planning (evaluator-integrity area only)**

- Does the owner accept R28 and R29, which remove agents' bypass rights and put three decisions with a human?

**Deferred to Planning**

- What is the allowlist in R23, and who may extend it?
- Which cells are exempt from the journal under R16, and by what measurable rule?
- Is one sandbox bundle shared by all machines in a process, or built per machine?
- Does the duration metric distinguish a business refusal from a success, and by what marker?
- Which existing spec packages become modules of the external evaluator?
- How are stack traces and debugging preserved for code that runs inside the sandbox?

### Sources / Research

- `docs/explainers/2026-11-30-cell-endgame.md`: the standalone explanation of this design, with a worked example, the fate of every current concept, and the positions that changed under challenge.
- `repos/constitution/GRADERS.md` and `repos/constitution/CODING_STANDARDS.md`: SF-GATE-1 to SF-GATE-6.
- `repos/effect/packages/effect/src/workflow/` and `repos/effect/packages/effect/src/cluster/`: the durable workflow engine and the entity runtime evaluated above.
- `packages/oxlint-plugin/oxlint-plugin-cell-architecture/` and `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/`: the 26 rules this design reduces to two.
- `packages/effect-cell-types/README.md`: the current one-pass cell.
- https://developers.cloudflare.com/durable-objects/api/alarms/ and https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/
- https://addyosmani.com/blog/own-the-outer-loop/: an independent check, not the author's say-so, decides when work is done.
