# systemfsoftware

[![License: Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-blue?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/systemfsoftware/systemfsoftware/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/systemfsoftware/systemfsoftware/actions)

Large language models generate code with subtle integration traps: mocks on internal glue that pass without testing real drivers, procedural branching that conceals untested code paths, and prose rules that are ignored when context windows compact.

**systemfsoftware** provides an architecture and verification toolchain designed to make illegal programs unrepresentable and prevent regressions at compile time and in CI:

1. **Pure decision workflows**: Business logic executes in pure, Schema-branded decisions with exhaustive dispatch over closed outcomes and no ambient I/O.
2. **Controlled state machines**: Stateful workflows with timers, waits, events or restoration run on XState behind the Effect machine boundary; one-shot Effects stay plain.
3. **Boundary testing**: Adapters are verified against real local system oracles (loopback sockets, temporary directories, child processes), not driver mocks.
4. **Automated gates**: Architectural contracts are enforced by the TypeScript compiler, Oxlint AST rules, property-test generators, and Stryker mutation testing.

```text
Input `I` -> Effect shell -> Effect<A, E, R>
                       │
                       ├─ Effect services and external facts
                       ├─ Workflow.decide -> Effect<Decision, DecisionError>
                       └─ Effect writes and response `A`
```

## Quick Start

`@systemfsoftware/effect-machine` is in beta. Install it from npm with its peer dependency:

```bash
pnpm add @systemfsoftware/effect-machine@beta 'effect@^4'
```

### 1. Declare the Pure Decision Workflow

A workflow is a pure function from a command to one of its declared outcomes or a typed error. Outcomes share a family brand (`Symbol.for`):

```ts
import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema as S } from 'effect'

// Family brand distinguishing this decision's variants
const AllocationTypeId: unique symbol = Symbol.for('inventory/Allocation')
type AllocationTypeId = typeof AllocationTypeId

export class AllocateStockCommand extends S.Class<AllocateStockCommand>('AllocateStockCommand')({
  orderId: S.String,
  requestedQuantity: S.Int.pipe(S.check(S.isGreaterThan(0))),
  availableQuantity: S.Int.pipe(S.check(S.isGreaterThanOrEqualTo(0))),
}) {}

export class StockAllocated extends S.TaggedClass<StockAllocated>()('StockAllocated', {
  orderId: S.String,
  quantity: S.Int,
}) {
  readonly [AllocationTypeId] = AllocationTypeId
}

export class InsufficientStockRefusal extends S.TaggedError<InsufficientStockRefusal>()('InsufficientStockRefusal', {
  orderId: S.String,
  deficit: S.Int,
}) {
  readonly [AllocationTypeId] = AllocationTypeId
}

export const allocateStockWorkflow = Workflow.make({
  name: 'inventory.allocate_stock',
  command: AllocateStockCommand,
  decision: StockAllocated,
  error: InsufficientStockRefusal,
  decide: (cmd) =>
    Match.value(cmd.availableQuantity >= cmd.requestedQuantity).pipe(
      Match.when(true, () =>
        Result.succeed(
          new StockAllocated({
            orderId: cmd.orderId,
            quantity: cmd.requestedQuantity,
          }),
        )),
      Match.when(false, () =>
        Result.fail(
          new InsufficientStockRefusal({
            orderId: cmd.orderId,
            deficit: cmd.requestedQuantity - cmd.availableQuantity,
          }),
        )),
      Match.exhaustive,
    ),
})
```

### 2. Write the Effectful Shell

Read through an Effect service, run the pure decision with `Workflow.decide`, and match its answer into the write. The decision is recorded on the span of the named operation:

```ts
import { Workflow } from '@systemfsoftware/effect-machine'
import { Context, Effect, Result } from 'effect'
import { AllocateStockCommand, allocateStockWorkflow } from './allocate-stock.workflow.js'

export class InventoryStore extends Context.Service<InventoryStore, {
  readonly getAvailableStock: (sku: string) => Effect.Effect<{ readonly quantity: number }>
  readonly commitAllocation: (orderId: string, quantity: number) => Effect.Effect<void>
}>()('InventoryStore') {}

export interface OrderRequest {
  readonly orderId: string
  readonly sku: string
  readonly requestedQuantity: number
}

export const allocateStock = Effect.fn('allocateStock')(function*(request: OrderRequest) {
  const inventory = yield* InventoryStore
  const stock = yield* inventory.getAvailableStock(request.sku)
  const outcome = yield* Effect.result(Workflow.decide(
    allocateStockWorkflow,
    AllocateStockCommand.make({
      orderId: request.orderId,
      requestedQuantity: request.requestedQuantity,
      availableQuantity: stock.quantity,
    }),
  ))
  return yield* Result.match(outcome, {
    onSuccess: ({ orderId, quantity }) =>
      Effect.as(inventory.commitAllocation(orderId, quantity), { status: 'allocated', orderId, quantity }),
    onFailure: ({ orderId, deficit }) => Effect.succeed({ status: 'refused', orderId, deficit }),
  })
})
```

### 3. Bind Services at the Composition Root

Provide the layer once at the entrypoint:

```ts
import { Effect, Layer } from 'effect'
import { allocateStock, InventoryStore } from './allocate-stock.js'

const InventoryLive = Layer.succeed(InventoryStore, {
  getAvailableStock: (_sku) => Effect.succeed({ quantity: 10 }),
  commitAllocation: (_orderId, _qty) => Effect.void,
})

const program = allocateStock({
  orderId: 'ord-123',
  sku: 'widget-a',
  requestedQuantity: 2,
}).pipe(Effect.provide(InventoryLive))
```

---

## Architectural Doctrine

The principles and design laws governing code in this repository live in standalone Compound Engineering packs:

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

## Install a package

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

| Package                                                      | What it is                                                            |
| :----------------------------------------------------------- | :-------------------------------------------------------------------- |
| [`@systemfsoftware/effect-machine`](packages/effect-machine) | Pure `Workflow` decisions, and state machines for programs that wait. |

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

---

## Documentation

- [Controlled Machines](compound-packs/controlled-machines): when XState is justified, and how pure decisions, effects, timers and restoration compose.
- [Effect Architecture](compound-packs/effect-architecture): adapter names, driver loading, instance state, layers, and service wiring.
- [Schema Modelling](compound-packs/schema-modelling): how Effect Schema declares invariants and wire shapes.
- [Testing](compound-packs/testing) and [Property Testing](compound-packs/property-testing): what a behaviour test proves, and what makes a property real.
- [Package Surface](compound-packs/package-surface): what a workspace package exposes through its `exports` map.
- [CONCEPTS.md](CONCEPTS.md): the domain vocabulary and verification gates.

The other packs under [`compound-packs/`](compound-packs) cover configuration, UI state and testing, design system, page accessibility, CI workflows and public-repository rules.

## Contributing

Local setup, Nix flakes, the commit convention and the pre-delivery check are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache 2.0. See [LICENSE](LICENSE).
