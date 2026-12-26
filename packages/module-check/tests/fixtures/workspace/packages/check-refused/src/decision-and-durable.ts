import { Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'
import { Workflow as DurableWorkflow } from 'effect/workflow'

const Command = Schema.Struct({ id: Schema.String })
const Done = Schema.TaggedStruct('Done', {})
const Waiting = Schema.TaggedStruct('Waiting', {})

export const settleOrder = Workflow.make<typeof Command.Type, typeof Done.Type | typeof Waiting.Type>({
  name: 'fixture.decision',
  decide: () => Result.succeed(Done.make({})),
})

export const eraseOrder = DurableWorkflow.make({
  name: 'eraseOrder',
  command: Command,
  decide: () => Result.succeed(Done.make({})),
})
