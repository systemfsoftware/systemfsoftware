import { Workflow } from '@systemfsoftware/effect-machine'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { Cool, Judge, TooWarm } from './fridge.schema.js'

export const judgeWarmth = Workflow.make({
  name: 'fridge.judge_warmth',
  command: Judge,
  decision: Schema.Union([Cool, TooWarm]),
  error: Schema.Never,
  decide: ({ celsius }) =>
    Result.succeed(celsius > 7 ? TooWarm.make({ degreesOver: celsius - 7 }) : Cool.make({ celsius })),
})
