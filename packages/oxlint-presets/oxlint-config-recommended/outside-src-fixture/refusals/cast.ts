import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Schema } from 'effect'

const State = Schema.TaggedStruct('State', {})
const Answer = Schema.TaggedStruct('Answer', {})

export const step = Machine.work(State, {
  run: () => Effect.succeed(Answer.make({})),
  answer: Answer,
  within: () => 1000,
  on: {
    Answer: () => State.make({}),
    TimedOut: () => State.make({}),
  },
})

export const parse = (value: unknown): string => value as string
export const hold = (value: any): any => value
