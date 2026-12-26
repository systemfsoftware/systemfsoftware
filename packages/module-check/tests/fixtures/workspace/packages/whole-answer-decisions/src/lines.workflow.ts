import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Command = Schema.Struct({ order: Schema.String })
const LineReserved = Schema.TaggedStruct('LineReserved', { sku: Schema.String })
const LineBackordered = Schema.TaggedStruct('LineBackordered', { sku: Schema.String })
const StockLine = Schema.Union([LineReserved, LineBackordered])

export const reserveLines = Workflow.make({
  command: Command,
  decision: Schema.Array(StockLine),
  error: Schema.Never,
  decide: ({ order }) =>
    Match.value(order.length > 0).pipe(
      Match.when(true, () => Result.succeed([LineReserved.make({ sku: order })])),
      Match.when(false, () => Result.succeed([LineBackordered.make({ sku: order })])),
      Match.exhaustive,
    ),
})
