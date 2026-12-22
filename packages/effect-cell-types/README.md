# @systemfsoftware/effect-cell-types

Pure, Schema-branded workflow decisions with typed failures.

`Workflow.make` constructs a synchronous decision whose command, outcomes and failures are Schema-declared.

## Install

```bash
pnpm add @systemfsoftware/effect-cell-types 'effect@^4'
```

`effect` is a peer dependency. The package targets Effect 4 and runs anywhere Effect runs.

## Quick start

```ts
import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Effect, Match, Result, Schema } from 'effect'

class ReserveStock extends Schema.TaggedClass<ReserveStock>()('ReserveStock', {
  sku: Schema.String,
  requested: Schema.Int,
  onHand: Schema.Int,
}) {}

const ReservationTypeId: unique symbol = Symbol.for('shop/Reservation')

class Reserved extends Schema.TaggedClass<Reserved>()('Reserved', {
  sku: Schema.String,
  quantity: Schema.Int,
}) {
  readonly [ReservationTypeId] = ReservationTypeId
}

class Backordered extends Schema.TaggedClass<Backordered>()('Backordered', {
  sku: Schema.String,
  short: Schema.Int,
}) {
  readonly [ReservationTypeId] = ReservationTypeId
}

class InvalidQuantity extends Schema.TaggedError<InvalidQuantity>()('InvalidQuantity', {
  requested: Schema.Int,
}) {}

const reserveStock = Workflow.make({
  command: ReserveStock,
  decision: Schema.Union([Reserved, Backordered]),
  error: InvalidQuantity,
  decide: ({ sku, requested, onHand }) =>
    Match.value(requested).pipe(
      Match.when((n) => n <= 0, () => Result.fail(InvalidQuantity.make({ requested }))),
      Match.when((n) => n <= onHand, () => Result.succeed(Reserved.make({ sku, quantity: requested }))),
      Match.orElse(() => Result.succeed(Backordered.make({ sku, short: requested - onHand }))),
    ),
})

const reserve = (command: ReserveStock) =>
  Result.match(reserveStock.decide(command), {
    onSuccess: (decision) => Effect.succeed(decision),
    onFailure: (error) => Effect.fail(error),
  })
```

## Decisions

`Workflow.make({ command, decision, error, decide })` is the only way to build a decision. It returns a branded object whose `.decide(command)` property is the pure `(command) => Result<Decision, Error>` function, so you can property-test the decision directly.

A decision takes one of two shapes:

- **One outcome per run.** `decision` is a union of tagged classes, like `Reserved | Backordered` above. The decision must choose between at least two outcomes, counting its errors, so a single success class is fine when `error` can happen. Use `error: Schema.Never` for a decision that cannot fail.
- **A list of events per run.** `decision` is `Schema.Array(Schema.Union([...]))`. The decision produces zero or more past-tense facts in order.

```ts
const placeOrder = Workflow.make({
  command: PlaceOrder,
  decision: Schema.Array(Schema.Union([OrderPlaced, ReceiptRequested])),
  error: Schema.Never,
  decide: ({ orderId, email }) =>
    Result.succeed([
      new OrderPlaced({ orderId }),
      ...(email === undefined ? [] : [new ReceiptRequested({ orderId, email })]),
    ]),
})
// placeOrder.decide(...) succeeds with [OrderPlaced, ReceiptRequested], or [OrderPlaced] when there is no email
```

The compiler refuses a decision that breaks these rules. Each refusal names the fix in the error message:

| You wrote                                                        | The error names         |
| ---------------------------------------------------------------- | ----------------------- |
| a `decide` that returns an `Effect` instead of a `Result`        | a `Result` mismatch     |
| a `decision` of `Schema.Boolean`, or an outcome without a `_tag` | `UntaggedDecision`      |
| one success class and `error: Schema.Never`                      | `SingleVariantDecision` |
| outcome classes without a shared family brand                    | `UnsharedTypeId`        |
| an outcome that is an `S.TaggedError`                            | `ErrorClassDecision`    |
| an error without a `_tag`                                        | `UntaggedError`         |
| a `decision` of `Schema.Never`                                   | `UninhabitedDecision`   |

## Services

Provide layers once at the composition root with `Effect.provide`; a scoped resource closes with the scope that built it.

## Polling and retries

A decision judges one command. To poll or retry, repeat the Effect program that reads, decides and writes, and let the outcome's tag say when to stop:

```ts
import { Effect, Predicate, Schedule } from 'effect'

const awaitReady = (target: Target) =>
  probe(target).pipe(
    Effect.repeat({ schedule: Schedule.spaced('500 millis'), until: Predicate.isTagged('Ready') }),
    Effect.timeoutOrElse({ duration: '30 seconds', orElse: () => Effect.succeed({ _tag: 'TimedOut' as const }) }),
  )
```

Each pass is its own run.

## Contributing

The package lives in the [systemfsoftware monorepo](https://github.com/systemfsoftware/systemfsoftware/tree/main/packages/effect-cell-types). Issues and pull requests are welcome there; see [CONTRIBUTING.md](../../CONTRIBUTING.md) for how changes are checked and released.

## License

[Apache-2.0](./LICENSE)
