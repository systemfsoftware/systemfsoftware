import { Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'
import { Workflow as DurableWorkflow } from 'effect/workflow'

const Command = Schema.Struct({ id: Schema.String })
const Done = Schema.TaggedStruct('Done', {})
const Waiting = Schema.TaggedStruct('Waiting', {})

export const settleOrder = Workflow.make({
  command: Command,
  decision: Schema.Union([Done, Waiting]),
  error: Schema.Never,
  decide: () => Result.succeed(Done.make({})),
})

export const eraseOrder = DurableWorkflow.make({
  name: 'eraseOrder',
  command: Command,
  decide: () => Result.succeed(Done.make({})),
})
