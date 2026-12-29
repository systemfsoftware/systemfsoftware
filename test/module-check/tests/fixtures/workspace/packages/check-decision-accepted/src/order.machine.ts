import { settleOrder } from '@fixture/decision-barrel'
import { Machine } from '@systemfsoftware/effect-machine'
import { Schema } from 'effect'

const Waiting = Schema.TaggedStruct('Waiting', { quantity: Schema.Int })
const Done = Schema.TaggedStruct('Done', {})

export const orderMachine = Machine.make({
  outcomes: [Done],
  start: () => Waiting.make({ quantity: 1 }),
  states: {
    Waiting: Machine.work(Waiting, {
      run: ({ quantity }) => runCharge(quantity),
      answer: Schema.Int,
      within: () => '1 minute',
      decide: {
        workflow: settleOrder,
        command: (_state, answer) => ({ quantity: answer, onHand: 1 }),
      },
      on: {},
    }),
  },
})
