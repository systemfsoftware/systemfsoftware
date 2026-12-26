import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'

const Command = Schema.Struct({ id: Schema.String })
const Done = Schema.TaggedStruct('Done', {})
const Pending = Schema.TaggedStruct('Pending', {})

export const settleOrder = Workflow.make<typeof Command.Type, typeof Done.Type | typeof Pending.Type>({
  name: 'fixture.decision',
  decide: () => Result.succeed(Done.make({})),
})

export const orderMachine = Machine.make({
  outcomes: [Done, Pending],
  start: () => Done.make({}),
  states: {},
})
