import { Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'

const Command = Schema.Struct({ id: Schema.String })
const Accepted = Schema.TaggedStruct('Accepted', {})
const Refused = Schema.TaggedStruct('Refused', {})

export const checkStock = Workflow.make({
  command: Command,
  decision: Schema.Union([Accepted, Refused]),
  error: Schema.Never,
  decide: () => Result.succeed(Accepted.make({})),
})
