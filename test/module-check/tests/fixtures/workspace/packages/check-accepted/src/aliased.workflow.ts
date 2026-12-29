import * as EffectMachine from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'

const Command = Schema.Struct({ requested: Schema.Int })
const Fits = Schema.TaggedStruct('Fits', {})
const Short = Schema.TaggedStruct('Short', {})

export const checkFit = EffectMachine.Workflow.make({
  command: Command,
  decision: Schema.Union([Fits, Short]),
  error: Schema.Never,
  decide: ({ requested }) => Result.succeed(requested <= 10 ? Fits.make({}) : Short.make({})),
})
