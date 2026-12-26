import { Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'

const Command = Schema.Struct({ quantity: Schema.Int })
const Marked = Schema.TaggedStruct('Marked', { quantity: Schema.Int })
const StockNotFound = Schema.TaggedError<StockNotFound>()('StockNotFound', {})

export const markStock = Workflow.make({
  command: Command,
  decision: Marked,
  error: StockNotFound,
  decide: ({ quantity }) => Result.succeed(Marked.make({ quantity })),
})
