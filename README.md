# systemfsoftware

[![License: Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-blue?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/systemfsoftware/systemfsoftware/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/systemfsoftware/systemfsoftware/actions)

TypeScript libraries for writing a whole program the way _Domain Modeling Made Functional_ describes: the business is a set of types, its rules are pure functions, and everything that touches the outside world stays at the edge. Built on [Effect](https://effect.website).

Say how a cancelled order answers one command, forget the other, and the program does not compile:

```typescript
Cancelled: { Place: () => Machine.stay() },
// Property 'Cancel' is missing in type '{ Place: () => Machine.Stay<never>; }'
```

Much of today's code is written by a model, faster than anyone can review it. So what a careful reviewer used to catch is caught here by something that runs every time.

## Philosophy

**What cannot happen cannot be written.** A state holds only the data it has in that state, so reading anything else does not compile. A rule on a value, such as "a balance is never below zero", is part of the state's schema: a change that would break it is refused, and the broken state is never handed on.

**Decisions are pure. Input and output stay at the edge.** A rule gets plain data and answers with plain data. It takes no clock, database or network, so a test needs no mock and the same input always gives the same answer.

**Every outcome has an answer.** Every command in every state, every event, every refusal. A missing one is a type error that names it, not a default branch.

**Everything is a plugin.** The database, the queue, the cloud and the test runner are parts you choose and can replace. The business code names none of them. This is how the code is shaped, not a framework to register with: a part is an ordinary value with a typed contract.

**Small parts make bigger parts of the same kind.** Two processes join into a process. Two domains join into a domain. Each part is useful alone, and nothing asks you to adopt the rest.

**A claim says what stands behind it.** A rule held by the compiler, a rule proved mathematically and a rule tested on many random values are three different things. Never describe one as another.

## One domain, from rules to reactions

First the words of the business: commands, events and one refusal. An amount is always above zero.

```typescript
import { Domain, Machine, MemoryStore, Process, Store } from '@systemfsoftware/effect-machine'
import { DateTime, Effect, Result, Schema } from 'effect'

import { askTheBank } from './bank.js' // (total: number) => Effect<{ accepted: boolean }>

const Cents = Schema.Int.check(Schema.isGreaterThan(0))

const Place = Schema.TaggedStruct('Place', { orderId: Schema.String, total: Cents })
const Cancel = Schema.TaggedStruct('Cancel', { orderId: Schema.String })
const Charge = Schema.TaggedStruct('Charge', { total: Cents })
const WasPlaced = Schema.TaggedStruct('WasPlaced', { orderId: Schema.String, total: Cents })
const WasCancelled = Schema.TaggedStruct('WasCancelled', {})
const WasCharged = Schema.TaggedStruct('WasCharged', { total: Cents })
const Declined = Schema.TaggedStruct('Declined', {})
```

An order is a saved state machine, run by [XState](https://stately.ai/docs): what it can be, and its answer to every command in every state. `key` says which order a command is for, `to` names the states an answer may lead to, `enter` moves there and says what happened, and `stay` changes nothing.

```typescript
const Basket = Machine.state(Schema.TaggedStruct('Basket', {}))
const Placed = Machine.state(Schema.TaggedStruct('Placed', { total: Cents }))
const Cancelled = Machine.state(Schema.TaggedStruct('Cancelled', {}))

const order = Machine.record({
  name: 'Order',
  key: ({ orderId }) => orderId,
  states: [Basket, Placed, Cancelled],
  initial: Basket,
  commands: [Place, Cancel],
  events: [WasPlaced, WasCancelled],
  errors: {},
}).answers({
  Basket: {
    Place: Machine.to(Placed)((_, { orderId, total }) => Placed.enter({ total }, [WasPlaced.make({ orderId, total })])),
    Cancel: Machine.to(Cancelled)(() => Cancelled.enter({}, [WasCancelled.make({})])),
  },
  Placed: {
    Place: () => Machine.stay(),
    Cancel: Machine.to(Cancelled)(() => Cancelled.enter({}, [WasCancelled.make({})])),
  },
  Cancelled: { Place: () => Machine.stay(), Cancel: () => Machine.stay() },
})
```

A payment is a process: typed stages, each with a pure step. A stage says which outside facts it `needs`, and `gather` is the one place that fetches them.

```typescript
const Settled = Process.stage(Schema.TaggedStruct('Settled', { total: Cents }))
  .needs(Schema.Struct({ accepted: Schema.Boolean }))

const payment = Process.make({
  name: 'Payment',
  command: Charge,
  stages: [Settled],
  events: [WasCharged],
  errors: [Declined],
})
  .steps({
    Settled: ({ total }, { accepted }) => accepted ? Result.succeed({ total }) : Result.fail(Declined.make({})),
  })
  .emits(({ total }) => [WasCharged.make({ total })])
  .gather({ Settled: ({ total }) => askTheBank(total) })
```

The shop joins them. `asks` says what people may send, and every event says what it causes and what happens when that is refused.

```typescript
export const shop = Domain.make({ name: 'Shop', asks: [Place, Cancel], parts: [order, payment] }).when(({ send }) => ({
  WasPlaced: ({ orderId, total }) => [
    send({
      command: Charge.make({ total }),
      refused: { Declined: () => [send({ command: Cancel.make({ orderId }) })] },
    }),
  ],
  WasCharged: Domain.publish,
  WasCancelled: Domain.publish,
}))
```

Each part runs on its own. You call it:

```typescript
const now = DateTime.makeUnsafe('2027-01-02T12:00:00Z')

order.decide(order.initial, Place.make({ orderId: 'a7', total: 500 }), { now }) // Result: the next state and its events, or a refusal
payment.run(Charge.make({ total: 500 })) // Effect: asks the bank, then the last stage and its events
```

`askTheBank` is the only thing in this example that talks to anyone.

Leave out `refused`, and the compiler says `Property 'refused' is missing` and names `Declined`. Leave out `WasCancelled`, and it names the event.

`Store` runs the whole shop. It saves the new state, the answer and the next commands together or not at all, and delivers what is due:

```typescript
const program = Effect.gen(function*() {
  yield* Store.handle(shop)({ id: 'request-1', command: Place.make({ orderId: 'a7', total: 500 }) })
  yield* Store.deliver(shop) // runs the Charge that WasPlaced caused
}).pipe(Effect.provide(MemoryStore.layer))
```

> [!NOTE]
> The same domain runs on `MemoryStore`, `PostgresStore` and `DurableObjectStore` with not one line changed. A store is a plugin like the rest: a database of yours needs six calls with plain data.

## Install

```bash
pnpm add @systemfsoftware/effect-machine@beta 'effect@^4'
```

Needs Node 24.11 or later. `@systemfsoftware/effect-machine` is in beta, and its API can change between releases. `Machine.record`, `Process`, `Domain` and `Store` come with the releases after `1.0.0-beta.4`. The parts it holds, and what each one refuses, are in [its README](packages/effect-machine).

## The rules in detail

Each pack holds the rules for one subject, with examples of code that follows them and code that does not:

- [Controlled Machines](compound-packs/controlled-machines): When XState is justified, how pure decisions remain separate from effects, and how controlled actors own time, restoration and Scope.
- [Effect Architecture](compound-packs/effect-architecture): Adapter names, driver loading, instance state, layer naming and service wiring across Effect 4 code.
- [Schema Modelling](compound-packs/schema-modelling): How Effect Schema declares invariants, states and foreign wire shapes, how refined values generate, and how failing generated laws and refusal properties are handled.
- [Configuration](compound-packs/configuration): How an application's settings reach its code through a `<Feature>Config` in context, and how each environment variable is declared as one described Config in src/config.ts.
- [Package Surface](compound-packs/package-surface): What a workspace package exposes through its exports map, under how many names, and how a change to that surface is versioned.
- [Testing](compound-packs/testing): What a behaviour test proves and is named for, what a test imports, where test doubles live, how fakes and adapters are proven, and how a failing test or a surviving mutant is resolved.
- [Property Testing](compound-packs/property-testing): What makes a property test a real property: drawn inputs that reach the decision, constructed boundaries and collisions, an oracle independent of the code under test, coverage the run proves, reproducible evidence the property can fail, which properties a Workflow decider needs, and how a reviewer tells a smoke property from an unproven one.
- [UI State](compound-packs/ui-state): How React component and hook code in an effect-atom application reads data, runs Effects and derives display values.
- [UI Testing](compound-packs/ui-testing): How a UI's behaviour is proven by Storybook stories: where a story's I/O comes from, how its fakes stay fresh, how a journey reads, and how stories query, size and fail.
- [Page Accessibility](compound-packs/page-accessibility): How a static or island site's built pages are accessibility-tested in a real browser: axe at WCAG 2.2 AA plus best-practice in every colour scheme and at narrow and wide widths, needs-review contrast and non-text contrast, keyboard, focus, pointer targets, 200% zoom, reflow and text spacing, reduced motion and pausable motion, forced colours, structure, text alternatives, forms, and ARIA snapshots of key regions.
- [Design System](compound-packs/design-system): How an app builds and styles UI with the Astryx design system through Tailwind: components, token utilities, where styles may be written, roots, themes and navigation.
- [Screen Content](compound-packs/screen-content): What a user-facing screen shows and says: real data, claims the deployed product delivers, failure states that say what happened and what to do next, and copy without stock AI patterns.
- [Check Hygiene](compound-packs/check-hygiene): What a CI check is for, and when a lint rule may be proposed and the shape it ships in.
- [Public Repository](compound-packs/public-repository): What a public repository never contains: private repository, package and product names, private tracker ids or local filesystem paths.

Concepts, definitions, and verification gates are indexed in [CONCEPTS.md](CONCEPTS.md).

---

## Other ways to install

Install `@systemfsoftware` packages from npm. Each release publishes them there: stable versions under `latest`, and prereleases from the `beta` branch under `beta`.

They are also available through a Nix flake, from the binary cache at **https://nix.systemfsoftware.com**. Add this repository as a flake input, and give your flake the cache as a substituter:

```nix
{
  nixConfig = {
    extra-substituters = "https://nix.systemfsoftware.com";
    extra-trusted-public-keys = "nix-cache-1:wXA8I4DayNW9q6enUyQA/P/nT38pGSTLt374t3gsn7M=";
  };

  inputs = {
    producer.url = "github:systemfsoftware/systemfsoftware/<rev>";
    nixpkgs.follows = "producer/nixpkgs";
    pnpm-release-management.url = "github:systemfsoftware/pnpm-release-management";
  };
}
```

Then take the producer's tarballs and a pnpm store built from them with `lib.mkProducerTarballs` and `lib.mkPnpmConsumerStore` from `pnpm-release-management`. The full consumer route, including the `files.".deps"` wiring, is in [Distribution through Nix](https://github.com/systemfsoftware/pnpm-release-management#distribution-through-nix).

With either route, third-party peers install from npm. For example, `effect` is `^4.1.4`:

```bash
pnpm add 'effect@^4'
```

## Packages

### Core architecture

| Package                                                      | What it is                                                         |
| :----------------------------------------------------------- | :----------------------------------------------------------------- |
| [`@systemfsoftware/effect-machine`](packages/effect-machine) | Lifecycles, processes, domains, pure decisions and state machines. |

### Test and build tooling

| Package                                                                               | What it is                                                                                  |
| :------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------ |
| [`@systemfsoftware/tsconfig`](packages/toolchain/tsconfig)                            | Shared TypeScript base configs.                                                             |
| [`@systemfsoftware/tsdown-config`](packages/toolchain/tsdown-config)                  | Shared tsdown build configuration.                                                          |
| [`@systemfsoftware/omp-typescript-discipline`](omp/plugins/omp-typescript-discipline) | OMP plugin that enforces project references for tooling files and pure tsconfig boundaries. |

### Oxlint rules and presets

| Package                                                                                                       | What it is                                                              |
| :------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------- |
| [`@systemfsoftware/oxlint-plugin-alchemy`](packages/oxlint-plugin/oxlint-plugin-alchemy)                      | Rules for `*.run.ts` entry files and deployed Worker entry classes.     |
| [`@systemfsoftware/oxlint-plugin-cell-architecture`](packages/oxlint-plugin/oxlint-plugin-cell-architecture)  | Rules for cell boundary isolation, tag discipline and export structure. |
| [`@systemfsoftware/oxlint-plugin-dmmf-workflow`](packages/oxlint-plugin/oxlint-plugin-dmmf-workflow)          | Purity and exhaustiveness rules for a `Workflow.make` decision body.    |
| [`@systemfsoftware/oxlint-plugin-effect-platform`](packages/oxlint-plugin/oxlint-plugin-effect-platform)      | Effect Platform entrypoint, I/O boundary and native-global rules.       |
| [`@systemfsoftware/oxlint-plugin-package-layout`](packages/oxlint-plugin/oxlint-plugin-package-layout)        | Rules for relative paths, `src/` imports and scripts in a package.      |
| [`@systemfsoftware/oxlint-plugin-test-discipline`](packages/oxlint-plugin/oxlint-plugin-test-discipline)      | Rules for property-test laws, test placement and test naming.           |
| [`@systemfsoftware/oxlint-config-recommended`](packages/oxlint-presets/oxlint-config-recommended)             | Preset combining the rule sets below.                                   |
| [`@systemfsoftware/oxlint-config-cell-architecture`](packages/oxlint-presets/oxlint-config-cell-architecture) | Preset for cell boundaries.                                             |
| [`@systemfsoftware/oxlint-config-dmmf`](packages/oxlint-presets/oxlint-config-dmmf)                           | Preset for workflow purity and schema boundaries.                       |
| [`@systemfsoftware/oxlint-config-rule-authoring`](packages/oxlint-presets/oxlint-config-rule-authoring)       | Preset for authoring custom Oxlint AST plugins.                         |

### In their own repositories

These packages left this repository. Each one is built, tested and versioned in its own `systemfsoftware/<repo>`:

| Repository          | Packages                                                                                                                                                                                                                                                                                                                                                                                                     |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `effect-readiness`  | `@systemfsoftware/effect-readiness`                                                                                                                                                                                                                                                                                                                                                                          |
| `effect-daemon`     | `@systemfsoftware/effect-daemon-spec`, `-conformance`, `-process`, `-socket`, `-cluster`                                                                                                                                                                                                                                                                                                                     |
| `effect-microvm`    | `@systemfsoftware/effect-microsandbox`, `@systemfsoftware/effect-daemon-microvm`                                                                                                                                                                                                                                                                                                                             |
| `effect-e2e`        | `@systemfsoftware/effect-e2e`, `-web`, `-cli`                                                                                                                                                                                                                                                                                                                                                                |
| `hex-schema`        | `@systemfsoftware/hex-schema`, `@systemfsoftware/effect-schema-extensions`                                                                                                                                                                                                                                                                                                                                   |
| `discern`           | `@systemfsoftware/discern`                                                                                                                                                                                                                                                                                                                                                                                   |
| `effect-memfs`      | `@systemfsoftware/effect-memfs`                                                                                                                                                                                                                                                                                                                                                                              |
| `npm-package`       | `@systemfsoftware/npm-package`                                                                                                                                                                                                                                                                                                                                                                               |
| `rx-effect`         | `@systemfsoftware/rx-effect`                                                                                                                                                                                                                                                                                                                                                                                 |
| `effect-schema-law` | `@systemfsoftware/effect-schema-law`, `-vite`, `-discovery`, `-recursion-budget`, `@systemfsoftware/oxlint-plugin-effect-schema`                                                                                                                                                                                                                                                                             |
| `testing`           | `@systemfsoftware/vitest`, `-conformance`, `-config`, `@systemfsoftware/stryker-config`, `@systemfsoftware/effect-gherkin-spec`, `@systemfsoftware/effect-spec-runtime`, `@systemfsoftware/effect-sim-kernel`, `-tests`, `@systemfsoftware/conformance-spec`, `@systemfsoftware/differential-spec`, `@systemfsoftware/trace-spec`, `@systemfsoftware/trace-taxonomy`, `@systemfsoftware/alchemy-stack-layer` |

## Roadmap: Non-Autoregressive Decisions (Jev)

Our strategy (`STRATEGY.md`) establishes a boundary: **No LLM-as-judge review products.** Gates must be executable programs that fail commands, not models generating opinions.

Certain decisions cannot be resolved by AST linting alone:

- Did a code diff introduce a breaking semantic change to a public API?
- Does a refactor increase regression risk?
- How should an un-typed incoming payload route across internal handlers?

To handle these questions without conversational prompts, our roadmap integrates **System One Decision Models** — specifically TypeSafe's **Jev** model via Effect v4's `Decision` and `DecisionModel` modules (`effect/ai/Decision`):

```text
Conversational LLM:
  Diff ──► [ Prompt ] ──► "Looks good to me" (Uncalibrated, non-reproducible)

System One Decision Gate:
  Diff ──► [ Jev DecisionModel ] ──► P(regression) = 0.84, Label = "breaking" (~35ms forward pass)
                 │
                 ▼
  Tri-State Evaluation:
  • >= 0.80   ──► Reject PR / require migration
  • <= 0.50   ──► Pass
  • 0.50–0.80 ──► Mark uncertain (route to human reviewer)
```

1. **Non-autoregressive forward passes**: Jev evaluates questions (classification, probability, rating) in a single ~35ms forward pass without token streaming.
2. **Three-valued logic**: Decisions produce one of three outcomes: `Match` ($\ge 0.80$), `Miss` ($\le 0.50$), or `Uncertain` ($0.50 - 0.80$). Unhandled uncertainty fails the gate instead of rounding down to false.
3. **Mutation analysis**: Integration with Stryker to predict surviving mutants and calculate test contribution scores.

---

## Reference Implementation

The architecture's worked example is the [Effect Endgame Starter Kit](https://github.com/systemfsoftware/effect-endgame-starter-kit): one Cloudflare Worker whose guestbook feature runs a pure `Workflow.make` decision over Effect RPC and D1, with its property laws, browser journeys and removal steps. Start a project from it with `gh repo create <name> --template systemfsoftware/effect-endgame-starter-kit`.

## Contributing

Local setup, Nix flakes, the commit convention and the pre-delivery check are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache 2.0. See [LICENSE](LICENSE).
