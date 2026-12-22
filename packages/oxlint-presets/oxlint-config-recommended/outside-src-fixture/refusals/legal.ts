import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Schema, Stream } from 'effect'

const Ready = Schema.TaggedStruct('Ready', {})
const Done = Schema.TaggedStruct('Done', {})
const Answer = Schema.TaggedStruct('Answer', {})

class Source extends Machine.Service<Source, {
  readonly read: () => Effect.Effect<typeof Answer.Type>
}>()('app/Source') {}

export const live = Source.layer({
  read: () => Effect.tryPromise(() => fetch('/read')).pipe(Effect.as(Answer.make({})), Effect.orDie),
})

const step = Machine.work(Ready, {
  run: () => Source.use((source) => source.read()),
  answer: Answer,
  within: () => 1000,
  on: {
    Answer: () => Done.make({}),
    TimedOut: () => Done.make({}),
  },
})

const watching = () =>
  Machine.make({
    outcomes: [Done],
    start: () => Ready.make({}),
    states: { Ready: step },
  })

export const program = (input: { readonly traceId: string }) =>
  Machine.run(watching(), {
    input,
    signals: Stream.empty,
    layer: live,
  })

export const options = { value: 1 } as const
