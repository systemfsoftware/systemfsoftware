import { Machine } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'

export const Asked = Schema.TaggedStruct('Asked', { traceId: Schema.String })
export const Paused = Schema.TaggedStruct('Paused', { traceId: Schema.String })
export const Answered = Schema.TaggedStruct('Answered', { value: Schema.String })
export const Echo = Schema.TaggedStruct('Echo', { value: Schema.String })
export const Answer = Schema.Union([Answered, Echo])
export const Tick = Schema.TaggedStruct('Tick', {})
export const Settled = Schema.TaggedStruct('Settled', { value: Schema.String })
export const Failed = Schema.TaggedStruct('Failed', { detail: Schema.String })
export const Expired = Schema.TaggedStruct('Expired', {})

export class SourceFailed
  extends Schema.TaggedError<SourceFailed, { readonly brand: unique symbol }>()('SourceFailed', {
    detail: Schema.String,
  })
{}

export type PollingInput = { readonly traceId: string }
export const OutcomesSchema = Schema.Union([Settled, Failed, Expired])
export type Outcomes = typeof OutcomesSchema.Type
export type Signals = typeof Tick.Type
export type AnswerType = typeof Answer.Type

export class Store extends Machine.Service<Store, {
  readonly read: (traceId: string) => Effect.Effect<AnswerType, SourceFailed>
}>()('@systemfsoftware/effect-machine/test-types/__fixtures__/polling/Store') {}

export const liveStore = Store.layer({
  read: (traceId) => Effect.succeed(Answered.make({ value: traceId })),
})

const readStore = (state: typeof Asked.Type) => Store.use((store) => store.read(state.traceId))

export const handlers = {
  Answered: (state: typeof Asked.Type, _fact: typeof Answered.Type) => Paused.make({ traceId: state.traceId }),
  Echo: (_state: typeof Asked.Type, fact: typeof Echo.Type) => Settled.make({ value: fact.value }),
  SourceFailed: (_state: typeof Asked.Type, fact: SourceFailed) => Failed.make({ detail: fact.detail }),
  Undecodable: (_state: typeof Asked.Type, fact: Machine.Undecodable) => Failed.make({ detail: fact.message }),
  TimedOut: (_state: typeof Asked.Type) => Expired.make({}),
}

export const askedStep = Machine.work(Asked, {
  run: readStore,
  answer: Answer,
  within: () => 1000,
  on: handlers,
})

export const pausedStep = Machine.wait(Paused, {
  signals: [Tick],
  within: () => 500,
  on: {
    Tick: (state, _tick) => Asked.make({ traceId: state.traceId }),
    TimedOut: () => Expired.make({}),
  },
})

export const outcomes = [Settled, Failed, Expired] as const
export const states = { Asked: askedStep, Paused: pausedStep }
export const start = ({ traceId }: PollingInput) => Asked.make({ traceId })

export const pollingMachine = Machine.make({ outcomes, start, states })
export const pollingProgram = Machine.run(pollingMachine, {
  input: { traceId: 'trace-1' },
  signals: Stream.empty,
  layer: liveStore,
})

type Loose = ReturnType<typeof JSON.parse>
export declare const looseMachine: Machine.Machine<PollingInput, Outcomes, Signals, Loose>
export const unfinishedMachine = { outcomes, start, states }
