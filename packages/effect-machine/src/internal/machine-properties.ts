/// <reference types="vitest/importMeta" />
import { Cause, Clock, Duration, Effect, Exit, Layer, Match, Schema, Stream } from 'effect'
import { TestClock } from 'effect/testing'
import { make, run, wait } from '../Machine.js'

const Staying = Schema.TaggedStruct('Staying', {})
const Choice = Schema.TaggedStruct('Choice', {})
const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })

const lateStreamMachine = make({
  outcomes: [Expired],
  start: (_input: undefined) => Staying.make({}),
  states: {
    Staying: wait(Staying, {
      signals: [Choice],
      within: () => Duration.seconds(1),
      on: {
        Choice: () => Staying.make({}),
        TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
      },
    }),
  },
})

const Count = Schema.TaggedStruct('Count', { n: Schema.Finite })
const Tick = Schema.TaggedStruct('Tick', {})
const Finished = Schema.TaggedStruct('Finished', { value: Schema.String })

const countMachine = make({
  outcomes: [Finished],
  start: (_input: undefined) => Count.make({ n: 0 }),
  states: {
    Count: wait(Count, {
      signals: [Tick],
      within: () => Duration.millis(100),
      on: {
        Tick: (state) => Count.make({ n: state.n + 1 }),
        TimedOut: (state) => Finished.make({ value: String(state.n) }),
      },
    }),
  },
})

const Waiting = Schema.TaggedStruct('Waiting', {})
const Sig = Schema.TaggedStruct('Sig', {})

const restartMachine = make({
  outcomes: [Expired],
  start: (_input: undefined) => Waiting.make({}),
  states: {
    Waiting: wait(Waiting, {
      signals: [Sig],
      within: () => Duration.millis(100),
      on: {
        Sig: () => Waiting.make({}),
        TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
      },
    }),
  },
})

const Hold = Schema.TaggedStruct('Hold', {})
const ExpiredAt = Schema.TaggedStruct('Expired', { at: Schema.Finite })

const infiniteMachine = make({
  outcomes: [ExpiredAt],
  start: (isWait: boolean) =>
    Match.value(isWait).pipe(
      Match.when(true, () => Waiting.make({})),
      Match.when(false, () => Hold.make({})),
      Match.exhaustive,
    ),
  states: {
    Waiting: wait(Waiting, {
      signals: [],
      within: () => Duration.infinity,
      on: { TimedOut: (_state, fact) => ExpiredAt.make({ at: fact.at }) },
    }),
    Hold: wait(Hold, {
      signals: [],
      within: () => Duration.infinity,
      on: { TimedOut: (_state, fact) => ExpiredAt.make({ at: fact.at }) },
    }),
  },
})

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  it.effect.prop(
    '∀m_Run_=LateStreamDefectReported',
    { of: [Schema.String], subject: run },
    (runMachine, [suffix]) =>
      Effect.map(
        Effect.exit(
          runMachine(lateStreamMachine, {
            input: undefined,
            signals: Stream.concat(
              Stream.make(Choice.make({})),
              Stream.fromEffect(Effect.die(new Error(`signal-stream-defect-after-signal-${suffix}`))),
            ),
            layer: Layer.empty,
          }),
        ),
        (exit) =>
          Exit.match(exit, {
            onSuccess: () => 'succeeded',
            onFailure: (cause) => String(Cause.squash(cause)),
          }).includes(`signal-stream-defect-after-signal-${suffix}`),
      ),
  )

  it.effect.prop(
    '∀t_Run_=SelfTransitionRepeats',
    {
      of: [Schema.Literals([1, 2, 3, 4])],
      subject: run,
      cover: {
        single: [(target) => target === 1, 0.05],
        four: [(target) => target === 4, 0.05],
      },
    },
    (runMachine, [target]) =>
      Effect.map(
        runMachine(countMachine, {
          input: undefined,
          signals: Stream.fromIterable(Array.from({ length: target }, () => Tick.make({}))),
          layer: Layer.empty,
        }),
        (outcome) =>
          Match.value(outcome).pipe(
            Match.tag('Finished', (finished) => finished.value === String(target)),
            Match.exhaustive,
          ),
      ),
  )

  it.effect.prop(
    '∀d_Run_=DeadlineRestarts',
    {
      of: [Schema.Literals([1, 2, 5, 10, 20])],
      subject: run,
      cover: {
        short: [(delay) => delay === 1, 0.05],
        long: [(delay) => delay === 20, 0.05],
      },
    },
    (runMachine, [delay]) =>
      Effect.gen(function*() {
        const startedAt = yield* Clock.currentTimeMillis
        const outcome = yield* runMachine(restartMachine, {
          input: undefined,
          signals: Stream.fromEffect(
            TestClock.adjust(Duration.millis(delay)).pipe(Effect.as(Sig.make({}))),
          ),
          layer: Layer.empty,
        })
        return outcome.at === startedAt + delay + 100
      }),
  )

  it.effect.prop(
    '∀w_Run_=InfiniteDeadlineNamesState',
    { of: [Schema.Boolean], subject: run },
    (runMachine, [isWait]) =>
      Effect.map(
        Effect.exit(
          runMachine(infiniteMachine, {
            input: isWait,
            signals: Stream.empty,
            layer: Layer.empty,
          }),
        ),
        (exit) => {
          const text = Exit.match(exit, {
            onSuccess: () => 'succeeded',
            onFailure: (cause) => String(Cause.squash(cause)),
          })
          const state = Match.value(isWait).pipe(
            Match.when(true, () => 'Waiting'),
            Match.when(false, () => 'Hold'),
            Match.exhaustive,
          )
          return text.includes(state) && text.includes('not finite')
        },
      ),
  )
}
