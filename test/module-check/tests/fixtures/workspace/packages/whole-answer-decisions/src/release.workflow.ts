import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Command = Schema.Struct({ quantity: Schema.Int, onHand: Schema.Int })
const Released = Schema.TaggedStruct('Released', { quantity: Schema.Int })
const Held = Schema.TaggedStruct('Held', { quantity: Schema.Int })
const StockMissing = Schema.TaggedError<StockMissing>()('StockMissing', {})
const StockLocked = Schema.TaggedError<StockLocked>()('StockLocked', {})

export const releaseStock = Workflow.make({
  command: Command,
  decision: Schema.Union([Released, Held]),
  error: Schema.Union([StockMissing, StockLocked]),
  decide: ({ quantity, onHand }) =>
    Match.value(quantity <= onHand).pipe(
      Match.when(true, () => Result.succeed(Released.make({ quantity }))),
      Match.when(false, () => Result.succeed(Held.make({ quantity: onHand }))),
      Match.exhaustive,
    ),
})
