import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Schema } from 'effect'

const State = Schema.TaggedStruct('State', {})
const Answer = Schema.TaggedStruct('Answer', {})

export const step = Machine.work(State, {
  run: () => Effect.tryPromise(() => fetch('/read')),
  answer: Answer,
  within: () => 1000,
  on: {
    Answer: () => State.make({}),
    TimedOut: () => State.make({}),
  },
})
