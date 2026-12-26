import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'

const Command = Schema.Struct({ id: Schema.String })
const Done = Schema.TaggedStruct('Done', {})
const Pending = Schema.TaggedStruct('Pending', {})

export const settleOrder = Workflow.make({
  command: Command,
  decision: Schema.Union([Done, Pending]),
  error: Schema.Never,
  decide: () => Result.succeed(Done.make({})),
})

export const orderMachine = Machine.make({
  outcomes: [Done, Pending],
  start: () => Done.make({}),
  states: {},
})
