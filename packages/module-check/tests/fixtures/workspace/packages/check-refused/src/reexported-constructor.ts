import { Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'
import { W } from './reexport-machine.js'

const Command = Schema.Struct({ id: Schema.String })
const Accepted = Schema.TaggedStruct('Accepted', {})
const Refused = Schema.TaggedStruct('Refused', {})

export const checkStock = W.make<typeof Command.Type, typeof Accepted.Type | typeof Refused.Type>({
  name: 'fixture.decision',
  decide: () => Result.succeed(Accepted.make({})),
})

export const reserveStock = Workflow.make<typeof Command.Type, typeof Accepted.Type | typeof Refused.Type>({
  name: 'fixture.decision',
  decide: () => Result.succeed(Accepted.make({})),
})
