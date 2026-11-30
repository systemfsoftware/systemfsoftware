---
title: The cell endgame, explained
date: 2026-11-30
input_shape: idea
subject: The proposed end state of cell architecture, and the decisions behind it
rendered_for: Engineers and agents who were not in the design discussion
---

# The cell endgame, explained

This document explains a proposed redesign of cell architecture: what exists today, why it falls short, what replaces it, and why each choice was made.
Nothing described here is built.
The binding requirements are in `docs/plans/2026-11-30-0326-feat-cell-endgame-plan.md`; the requirement IDs cited here (R1 to R34) refer to that plan.

## The short version

Today a cell is one stateless pass around a pure decision, and lint rules find decisions by file suffix.
The proposal makes the cell a pure state machine that only a host can run.
The host owns storage, effects, timers and telemetry, and runs every step in a sandbox that has no clock, randomness or network.
The checks that judge the code move out of the repository being judged.

Three things change for an author:

1. You write a machine and a set of transport-only ports. You no longer write loops, timers, retries or the five sandwich phases.
2. You cannot make a decision impure, and you cannot leave one in shell code, because the capabilities to do so are not reachable.
3. You can replay any production incident and run a new version in shadow, because every input is recorded.

## Cell architecture today

These terms are defined in `CONCEPTS.md` and `packages/effect-cell-types/README.md`.

| Term                  | What it is today                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------- |
| Workflow              | A pure decision function: typed command in, decision or error out, no I/O                     |
| Sandwich              | The builder that wraps a workflow in five phases: read, decode, decide, encode, write         |
| Cell                  | One compiled sandwich. The README states "A cell is always one pass"                          |
| CommandRejected       | The automatic outcome when raw input fails the command schema                                 |
| Decision family brand | A compile-time token that stops decision variants leaking between workflows                   |
| Unit of Work          | A serializable Postgres transaction that runs one sandwich's read, decision and save together |
| Handle, Blueprint     | Typestate helpers for resources and operations                                                |

Enforcement is 26 custom lint rules across two plugins, `packages/oxlint-plugin/oxlint-plugin-cell-architecture/` and `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow/`.
Most of them decide which code to check by file suffix.

## Why it has to change

**A cell cannot remember or wait.**
Anything with state across ticks, a timer, a retry, a socket or a schedule lives outside the cell, in shell code no cell check sees.
In consuming applications that is where watchers, pollers, alarms, sweepers and agent threads sit.

**Suffix scoping contradicts the organisation's own rules.**
A lint rule sees one file and cannot follow an import, so a suffix is the only way to make purity visible across files.
`repos/constitution/GRADERS.md` SF-GATE-4 says graders apply to code "by what it is and does, never its name or file path".
A decision moved to an unsuffixed helper leaves the checked set.

**Every static boundary is text the author can edit.**
This was tested.
A TypeScript project with no standard library makes `Date.now()`, `fetch` and array mutation compile errors.
Two lines in the same file, `declare const Date: { now(): number }` and a matching one for `fetch`, remove the errors, and the step reads the clock.

**The failure that actually happens is omission.**
In the consuming applications no cell rule was disabled and no configuration was loosened.
Decisions simply stayed in code the checks never looked at, including decisions hidden in how shell code interprets a result.

**The judge is editable by the work it judges.**
The required status check is defined by a workflow in the same repository, lint configuration is a file in the diff, and the identity that merges can bypass the ruleset.
When the author and the merger are both agents, a check the diff can change is not a check.

## The new architecture

The redesign has six layers. Only the first is code an application author writes.

| Layer  | What it contains                                                                                                      | Requirements         |
| ------ | --------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Author | Pure machines, transport-only ports, one manifest that mounts them                                                    | R1 to R9             |
| Build  | Compile, bundle each machine for the sandbox, walk the production import graph, compare schemas with the base branch  | R19, R23, R24        |
| Judge  | An evaluator in a separate repository: universal property tests, crash-point tests, exemption counts that cannot rise | R25 to R27, R31, R32 |
| Run    | A host per platform that runs the tick protocol below                                                                 | R10 to R15, R20, R22 |
| Record | Stored state, an input journal, an archive, replay and shadow versions                                                | R16 to R18           |
| Govern | No agent can bypass a check; a human approves three kinds of change                                                   | R28 to R30           |

### Two kinds of cell

Most cells today answer one request: read some rows, decide, save some rows. Those stay close to what they are now.

| Kind             | Used for                                                                                            | Where its state lives                                                      | How it stays atomic                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Request cell     | One request against relational data                                                                 | Ordinary relational tables, with their foreign keys, constraints and joins | Reads, the decision and same-database writes run in one serializable transaction that retries on conflict (R35) |
| Stateful machine | Anything that remembers across ticks or waits: watchers, pollers, sockets, agent threads, schedules | A stored state value per key                                               | State, journal row and outbox rows commit together (R10)                                                        |

Both run the same kind of pure step in the same sandbox, and both send external effects through the outbox.
A request cell that only touches its own database writes no outbox row at all.

### The machine

A machine is a pure function from state, an input and the current time to a new state, a reply, a list of commands and a list of queries.
A stateless decision is the same thing with no state.

- **Commands** change the outside world. They are stored in an outbox in the same transaction as the state, then sent after commit with a deterministic ID.
- **Queries** only read. They are not stored, because a lost read is simply asked again on the next wake.
- **The wake time** is computed from state by a pure function. No step sets or clears a timer, so the timer cannot disagree with the state.
- **A refusal** is one variant of the reply. There is no separate error channel.

### The tick

```mermaid
flowchart TB
  I[Input, observation or wake] --> D{Decodes?}
  D -->|no| X[Reject. State and wake unchanged]
  D -->|yes| S[Step runs in the sandbox]
  S --> C[One transaction: state, journal row, outbox rows]
  C --> W[Arm the wake derived from state]
  C --> O[Send commands in order, each with its ID]
  C --> Q[Run queries]
  O --> B[Raw result becomes an observation]
  Q --> B
  B --> I
```

The host, not the adapter, applies the timeout and wraps each result as succeeded, timed out or failed.
That result re-enters the machine as an input, so the machine decides what a timeout or an error means.

### The hosts

The same compiled machine runs on three hosts, covered by one protocol test suite.

| Host                | Built on                                           | Why                                                                                                                  |
| ------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Cluster host        | Effect's cluster entities, for SQLite and Postgres | They already provide keyed mailboxes, deduplication and durable timers (`repos/effect/packages/effect/src/cluster/`) |
| Durable Object host | Cloudflare Durable Objects                         | The cluster cannot run there; the platform already gives one writer per object, synchronous transactions and alarms  |
| Simulation host     | The simulation kernel                              | Deterministic time, scheduling and crash injection for tests and replay                                              |

### The sandbox

Every step runs inside QuickJS compiled to WebAssembly, in production and in CI.
The sandbox has no clock, randomness, locale, network or host import, and values cross its boundary by copy.
A declaration or a cast in the source cannot bring a capability back, because the capability does not exist at run time.

## A worked example

This example is invented for this document. The proposed API names are illustrative.

A watchdog checks a pause flag every second. When the flag is set it tells a job queue to cancel everything, and it retries with backoff until the queue confirms nothing is left.

### Before

```ts
// Shell code decides what counts as success, and that a timeout is a failure.
const attempt = JobQueue.use((queue) => queue.cancelAll).pipe(
  Effect.timeout(Duration.seconds(2)),
  Effect.map((answer) => Result.isSuccess(answer) && answer.success.notCancelled.length === 0),
  Effect.orElseSucceed(() => false),
)

// Shell code decides that an unreadable flag means paused.
const pausedNow = PauseFlag.use((flag) => flag.current).pipe(
  Effect.map(({ paused }) => paused),
  Effect.catchDefect(() => Effect.succeed(true)),
)

// State is held in memory and lost on restart. The loop is hand-written.
export const layer = Layer.effectDiscard(
  Ref.make<Episode>(noEpisode).pipe(
    Effect.flatMap((episode) => step(episode).pipe(Effect.andThen(Effect.sleep(POLL)), Effect.forever)),
    Effect.forkScoped,
  ),
)
```

The pure decision exists, but three more decisions are made around it where no check looks, the state does not survive a restart, and a crash between sending the cancel and recording the outcome loses the outcome.

### After

Ports carry transport only. The write port cannot be called without the token the host mints.

```ts
export const ReadPauseFlag = QueryPort.make({
  tag: 'ReadPauseFlag',
  request: Schema.Void,
  response: PauseFlagWire,
  error: FlagReadError,
  execute: () => PauseFlag.use((flag) => flag.current),
})

export const CancelAll = CommandPort.make({
  tag: 'CancelAll',
  request: Schema.Void,
  response: CancelAllWire,
  error: QueueError,
  execute: (token) => JobQueue.use((queue) => queue.cancelAll),
})
```

The three decisions move into the machine, each spelled out with no fallback arm.

```ts
const paused = (o: Observation<typeof ReadPauseFlag>) =>
  matchTag(o, {
    'ReadPauseFlag.Succeeded': ({ payload }) => payload.paused,
    'ReadPauseFlag.TimedOut': () => true,
    'ReadPauseFlag.Failed': () => true,
  })

const answered = (o: Observation<typeof CancelAll>) =>
  matchTag(o, {
    'CancelAll.Succeeded': ({ payload }) => payload.notCancelled.length === 0,
    'CancelAll.TimedOut': () => false,
    'CancelAll.Failed': () => false,
  })
```

The machine replaces the in-memory state, the loop and the clock read.

```ts
export const watchdog = Machine.make({
  name: 'jobs.cancel_watchdog',
  stateVersion: 1,
  state: Schema.Struct({ episode: Episode, nextPollAt: Schema.Int }),
  wakeAt: (s) => s.nextPollAt,
  step: (ctx, s, input) =>
    matchTag(input, {
      'Cell.Wake': () => ({
        state: { ...s, nextPollAt: ctx.now + 1000 },
        queries: [ReadPauseFlag.ask(500)],
        commands: [],
      }),
      'ReadPauseFlag.Succeeded': (o) => decide(ctx.now, s, paused(o)),
      'ReadPauseFlag.TimedOut': (o) => decide(ctx.now, s, paused(o)),
      'ReadPauseFlag.Failed': (o) => decide(ctx.now, s, paused(o)),
      'CancelAll.Succeeded': (o) => afterAttempt(ctx.now, s, answered(o)),
      'CancelAll.TimedOut': (o) => afterAttempt(ctx.now, s, answered(o)),
      'CancelAll.Failed': (o) => afterAttempt(ctx.now, s, answered(o)),
    }),
})

CellHost.serve({ machines: [watchdog], ports: [ReadPauseFlag, CancelAll] })
```

### What the example shows

- The state is stored, so a restart resumes the episode.
- If the process dies after the cancel is committed and before it is sent, the host sends it on restart with the same ID.
- Application code contains no loop, sleep, timeout or retry.
- The cost is real: one function becomes several steps, and every outcome of every port is written out.
- A watcher that needs several reads before deciding asks for them as one named batch and receives one input holding every result, each still raw (R36). It does not collect them one at a time.

## What happens to each current concept

| Today                                             | End state                                                                                                                                         | Fate           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Cell, as a five-phase sandwich                    | The host's tick. Authors no longer write the phases                                                                                               | Replaced       |
| Workflow constructor                              | A machine or stateless decision: same idea, not callable from application code, run in the sandbox                                                | Changed        |
| Named sandwich constructor                        | Hosts: one-shot for requests, stateful for anything with memory or a timer                                                                        | Replaced       |
| Writer sandwich                                   | A thin telemetry wrapper for code that decides nothing                                                                                            | Kept           |
| CommandRejected                                   | Same meaning                                                                                                                                      | Kept           |
| Decision family brand                             | Same, as a compile-time witness                                                                                                                   | Kept           |
| Error channel                                     | A refusal becomes a reply variant (R3)                                                                                                            | Deleted        |
| Cell combinators                                  | Effect's own combinators, and sub-decisions through the host context (R5)                                                                         | Deleted        |
| Boundary adapter                                  | A port: transport only (R8)                                                                                                                       | Changed        |
| Unit of Work                                      | Kept and generalised: a request cell's reads, decision and same-database writes run in one serializable transaction, on Postgres and SQLite (R35) | Changed        |
| Store                                             | Two stores, one for relational request cells and one for machine state, each with a law suite its fake and its real adapter both pass (R37)       | Changed        |
| Grain Table and context provision                 | Kept: every port and store is wired once at the entrypoint, now at host scope (R38)                                                               | Kept           |
| Run span, duration histogram, failure record      | Kept and emitted by the host; the failure record gains the replay command (R39)                                                                   | Kept           |
| Instrumentation brand on command schemas          | Kept on input and command schemas, limited to primitive values                                                                                    | Kept           |
| Conformance, differential and trace spec packages | Their jobs become store law suites, version comparison and journal replay in the evaluator                                                        | Changed        |
| Gherkin spec package, schema auto-discovery       | Outside cell architecture; unchanged by this design                                                                                               | Out of scope   |
| Handle, Blueprint                                 | Unchanged, moved to their own package (R34)                                                                                                       | Moved out      |
| File suffixes and file-layout rules               | None (R21)                                                                                                                                        | Deleted        |
| 26 lint rules                                     | Two remain in the cell plugin (R33); typestate rules move with their package; general hygiene rules leave the plugin; the rest are deleted        | Mostly deleted |
| Purity lint rule                                  | Its allowlist moves into the graph verifier; the sandbox is the guarantee (R20, R23)                                                              | Changed        |
| Simulation kernel                                 | Becomes the third host and gains replay (R12, R17)                                                                                                | Changed        |

## The decisions, and what was rejected

**How do checks know which code is a decision?**
They stop asking. Stores, write clients, alarms and the clock are reachable only through a host that accepts a machine, so a decision that matters cannot live anywhere else.

| Option                                    | Verdict                   | Why                                                                       |
| ----------------------------------------- | ------------------------- | ------------------------------------------------------------------------- |
| File suffix                               | Rejected                  | Violates SF-GATE-4; breaks when logic moves to a helper                   |
| Syntax-only rule with no scope            | Rejected                  | Cannot follow an import or tell a decision from an adapter                |
| Type-aware custom lint                    | Rejected                  | The lint plugin API exposes no type information, and purity is not a type |
| Compiler project with no standard library | Rejected as the guarantee | Two local declarations defeat it                                          |
| Capability inversion plus a sandbox       | Adopted                   | Defeats both omission and declaration                                     |

**Where does a step run?**

| Option                           | Verdict  | Why                                                                        |
| -------------------------------- | -------- | -------------------------------------------------------------------------- |
| QuickJS compiled to WebAssembly  | Adopted  | Synchronous, so it runs inside a storage transaction; no ambient authority |
| Hardened JavaScript compartments | Rejected | Freezing host intrinsics risks the Effect runtime and database drivers     |
| ShadowRealm                      | Rejected | Unavailable by default, and it exposes clock and locale                    |
| A separate isolate or worker     | Rejected | Asynchronous messaging cannot run inside a synchronous transaction         |

**What hosts a machine?**

| Option                           | Verdict                  | Why                                                                                                      |
| -------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------- |
| Effect's durable workflow engine | Rejected                 | It replays impure code against a journal, so determinism is a convention; refactors break in-flight runs |
| Effect's cluster entities        | Adopted where they run   | Keyed mailboxes, deduplication and durable timers already exist                                          |
| Durable Objects                  | Adopted on that platform | The cluster cannot run there                                                                             |
| A fully bespoke runtime          | Rejected                 | It would rebuild the two above                                                                           |

**Positions that changed under challenge.**
The first version of this design was challenged with evidence from code. These reversals are part of the record:

| First position                                            | Final position                                     | What changed it                                                                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purity rule bans a list of globals                        | Purity rule allows a list of identifiers           | A ban list lets the next ambient API through                                                                                                                  |
| Handlers may map results                                  | The host wraps raw results; adapters cannot branch | Real shell code was collapsing results to booleans                                                                                                            |
| Every read is a durable effect                            | Reads are queries and are not stored               | A one-second poll would write an outbox row per tick                                                                                                          |
| Typestate helpers deleted                                 | Moved to their own package                         | They carry typestate nothing else provides                                                                                                                    |
| Error channel kept                                        | Removed                                            | Almost every workflow already declares no error                                                                                                               |
| Four wake commands                                        | Wake derived from state                            | A forgotten clear leaves a stale alarm                                                                                                                        |
| Scope by a new suffix                                     | No suffix                                          | SF-GATE-4                                                                                                                                                     |
| Rely on the platform retrying a failed alarm              | The host re-arms the wake                          | The platform retries at most six times                                                                                                                        |
| Verifier bans a list of I/O packages                      | Verifier allows a list of packages                 | The same fail-open fault as the purity ban list                                                                                                               |
| Unit of Work deleted                                      | Unit of Work kept and generalised                  | Most cells are stateless requests over relational tables; without a transaction a concurrent writer invalidates the read                                      |
| Each read returns as its own input                        | One batch of reads returns as one input            | A three-read poll cost five steps and twelve result arms                                                                                                      |
| Delete the Gherkin spec package and schema auto-discovery | Left alone, outside this design                    | The stated reasons did not match the code: steps are typed functions, not pattern-matched text, and discovery keys on how an export is declared, not its name |

## How cheating is prevented

The design assumes the author is an agent under pressure to make checks pass.

| Cheat                                                        | What stops it                                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Add a declaration, cast or disable comment                   | The sandbox has no such capability at run time; exemption counts cannot rise (R20, R27)                            |
| Edit the lint configuration, CI workflow or a pinned library | The evaluator runs from another repository, and a pull request may not touch both judge and judged code (R25, R26) |
| Leave the decision in shell code                             | Shell code cannot reach a store, a write client or a timer (R22, R23)                                              |
| Write a hollow machine and decide in the adapter             | The host wraps raw results; adapters carry no branching (R8)                                                       |
| Write tautological or skipped tests                          | Universal properties run from the external evaluator on every machine (R31)                                        |
| Regenerate traces or schema snapshots                        | Baselines come from the base branch; records are append-only and read-only to CI (R19, R25)                        |
| Declare a write as a query                                   | A query port never receives a write token (R7)                                                                     |
| Merge around the gate                                        | No agent identity can bypass a required check (R28)                                                                |

Five things remain open to a determined or careless author, and review has to cover them:

- A new adapter can declare a wire schema that omits a field.
- A domain property test can assert something true and weak.
- A counterparty can ignore the idempotency key.
- A reviewing model can miss a business error.
- The no-branching rule for adapters is syntactic, so logic can hide in a helper the adapter calls.

## What is known, and how

**Measured for this design**, on Node 24 with Effect 4.1.4 and a synchronous QuickJS WebAssembly build:

- A machine using Effect's `Result`, `Match` and `Schema` runs in the sandbox with `Date` deleted, once `TextEncoder` and `TextDecoder` are stubbed and the bundle targets ES2021 syntax.
- A step that reads the clock throws there.
- One step costs about 33 microseconds, against 2 natively. The bundle takes about 50 milliseconds to load.
- The compiler-project experiment and its two-line defeat, described above.

**Read from documentation:**

- A Durable Object's synchronous transaction needs a synchronous callback and SQLite-backed storage.
- A Durable Object alarm is retried at most six times.

**Assumed, not yet verified:**

- The sandbox runs under Bun and the Workers runtime, inside each one's synchronous transaction.
- Effect's cluster runner works on Bun with SQLite. The module is marked unstable upstream.
- The organisation's plan supports an organisation-required workflow.

## Open questions

1. **Who may bypass and who must approve.** R28 and R29 remove agents' bypass rights and put three decisions with a human. Both change standing practice and need the repository owner's ruling.
2. **How a refusal is counted.** One review round removed the marker that tells a business refusal from a success in the duration metric; the next reinstated it. Planning settles which holds.
3. **The verifier's allowlist.** Which packages application modules may import, and who may extend the list.
4. **Debugging inside the sandbox.** How stack traces and breakpoints survive for code that runs there.

## Glossary

| Term         | Meaning in this design                                                          |
| ------------ | ------------------------------------------------------------------------------- |
| Machine      | A pure, versioned step function with state                                      |
| Decision     | A machine with no state                                                         |
| Host         | The runtime that runs machines, commits state and dispatches effects            |
| Port         | A typed adapter to the outside world; a command port writes, a query port reads |
| Observation  | The raw result of a port call, as succeeded, timed out or failed                |
| Outbox       | Rows written with the state that list commands still to send                    |
| Journal      | The recorded inputs and times for a cell, used for replay                       |
| Request cell | A stateless cell that runs one request inside one database transaction          |
| Gather       | A named batch of reads whose results arrive together as one input               |
| Shadow       | A second machine version fed live inputs with its effects suppressed            |
| Evaluator    | The checks that judge a pull request                                            |
