import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Schema } from 'effect'
import { fetch as go } from 'undici'

const State = Schema.TaggedStruct('State', {})
const Answer = Schema.TaggedStruct('Answer', {})

export const ask = (url: string) => go(url)

export const step = Machine.work(State, {
  run: () => Effect.succeed(Answer.make({})),
  answer: Answer,
  within: () => 1000,
  on: {
    Answer: () => State.make({}),
    TimedOut: () => State.make({}),
  },
})
