import { Machine, Program } from '@systemfsoftware/effect-machine'
import type * as Effect from 'effect/Effect'
import { Judge, Measured, Measuring, Resting } from './fridge.schema.js'
import { judgeWarmth } from './judge-warmth.workflow.js'

export class Thermometer extends Machine.Service<Thermometer, {
  readonly read: (fridge: string) => Effect.Effect<typeof Measured.Type>
}>()('@systemfsoftware/effect-machine/__tests__/fridge/Thermometer') {}

interface Watched {
  readonly fridge: string
}

const rest = ({ fridge }: Watched) => Resting.make({ fridge })

/** Measures, rests for a minute, and never ends. */
const watch = Machine.make({
  outcomes: [],
  start: ({ fridge }: Watched) => Measuring.make({ fridge }),
  states: {
    Measuring: Machine.work(Measuring, {
      run: ({ fridge }) => Thermometer.calls.read(fridge),
      answer: Measured,
      within: () => '20 seconds',
      decide: { workflow: judgeWarmth, command: (_, { celsius }) => Judge.make({ celsius }) },
      on: { Cool: rest, TooWarm: rest, Undecodable: rest, TimedOut: rest },
    }),
    Resting: Machine.wait(Resting, {
      signals: [],
      within: () => '1 minute',
      on: { TimedOut: ({ fridge }) => Measuring.make({ fridge }) },
    }),
  },
})

export const watching = (fridge: string) => Program.run({ machine: watch, input: { fridge } })
