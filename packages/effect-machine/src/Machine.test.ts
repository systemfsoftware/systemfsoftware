import { describe, it } from '@systemfsoftware/vitest'
import { Cause, Context, DateTime, Deferred, Effect, Fiber, Layer, Match, Option, Result, Schema, Stream } from 'effect'
import { TestClock } from 'effect/testing'
import { type Checkpoint, CheckpointRefused, Machine, memoryStore, RevisionConflict, Store } from './mod.js'

const Charging = Schema.TaggedStruct('Charging', { order: Schema.String, since: Schema.DateTimeUtc })
const Confirming = Schema.TaggedStruct('Confirming', { order: Schema.String, receipt: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { why: Schema.Literals(['declined', 'late', 'cancelled']) })

const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
const Declined = Schema.TaggedStruct('Declined', {})
const Confirmed = Schema.TaggedStruct('Confirmed', {})
const Cancelled = Schema.TaggedStruct('Cancelled', {})

const Charge = Machine.write({
  tag: 'Charge',
  input: Schema.Struct({ order: Schema.String }),
  fact: Schema.Union([Charged, Declined]),
})
const Confirm = Machine.read({ tag: 'Confirm', input: Schema.Struct({ receipt: Schema.String }), fact: Confirmed })
const Deadline = Machine.timer('Deadline')

const charge = Charge.make({ order: 'order-7' })
const deadline = Deadline.make({ at: 1000 })
const unpaid = (why: 'declined' | 'late' | 'cancelled') => Machine.done(Unpaid.make({ why }))

const pay = (version = 1, events: Stream.Stream<typeof Cancelled.Type> = Stream.empty) =>
  Machine.run({
    id: 'pay/order-7',
    version,
    state: Schema.Union([Charging, Confirming]),
    outcome: Schema.Union([Paid, Unpaid]),
    ports: [Charge, Confirm, Deadline],
    events,
    start: Machine.next({
      state: Charging.make({ order: 'order-7', since: DateTime.makeUnsafe(5) }),
      commands: [charge, deadline],
    }),
    decide: (state, fact) =>
      Match.value(fact).pipe(
        Match.tag('Charged', ({ receipt }) =>
          Machine.next({
            state: Confirming.make({ order: state.order, receipt }),
            commands: [Confirm.make({ receipt }), deadline],
          })),
        Match.tag('Confirmed', () =>
          Match.value(state).pipe(
            Match.tag('Charging', () => Machine.next({ state, commands: [charge, deadline] })),
            Match.tag('Confirming', ({ receipt }) => Machine.done(Paid.make({ receipt }))),
            Match.exhaustive,
          )),
        Match.tag('Declined', () => unpaid('declined')),
        Match.tag('Deadline', () => unpaid('late')),
        Match.tag('Cancelled', () => unpaid('cancelled')),
        Match.exhaustive,
      ),
  })

const Racing = Schema.TaggedStruct('Racing', { winners: Schema.Array(Schema.String) })
const Raced = Schema.TaggedStruct('Raced', { winners: Schema.Array(Schema.String) })

/** Races a write against a timer, then goes on for a while after the first of them answers. */
const race = Machine.run({
  id: 'race',
  version: 1,
  state: Racing,
  outcome: Raced,
  ports: [Charge, Confirm, Deadline],
  start: Machine.next({ state: Racing.make({ winners: [] }), commands: [charge, deadline] }),
  decide: ({ winners }, fact) =>
    Match.value(fact).pipe(
      Match.tag('Charged', 'Declined', 'Deadline', ({ _tag }) =>
        Machine.next({
          state: Racing.make({ winners: [...winners, _tag] }),
          commands: [Confirm.make({ receipt: 'r-1' })],
        })),
      Match.tag('Confirmed', () => Machine.done(Raced.make({ winners }))),
      Match.exhaustive,
    ),
})

const confirmedLater = Confirm.readLayer(() => Effect.delay(Effect.succeed(Confirmed.make({})), '1 second'))
const confirmed = Confirm.readLayer(() => Effect.succeed(Confirmed.make({})))
const paid = Paid.make({ receipt: 'r-1' })

/** Gives other work every chance to run first, as a call to a real store does. */
const roundTrip = Effect.forEach(Array.from({ length: 20 }), () => Effect.yieldNow, { discard: true })

/** A store that outlives a run, with a log of what happened in order. */
const shared = Effect.map(Layer.build(memoryStore), (built) => {
  const store = Context.get(built, Store)
  const log: Array<string> = []
  return {
    log,
    store,
    layer: Layer.succeed(Store, {
      load: store.load,
      save: (checkpoint, expected) =>
        Effect.tap(
          Effect.andThen(roundTrip, store.save(checkpoint, expected)),
          () => Effect.sync(() => log.push(`save ${checkpoint.revision}`)),
        ),
    }),
  }
})

const charges = (log: Array<string>, answer: Effect.Effect<typeof Charged.Type>) =>
  Charge.writeLayer((input, key) => Effect.andThen(Effect.sync(() => log.push(`charge ${input.order} ${key}`)), answer))

const receipt = Effect.succeed(Charged.make({ receipt: 'r-1' }))

describe('Machine.run', () => {
  it('Should_SaveEachStepBeforeItsWorkStarts_When_TheRunGoesToTheEnd', function*({ expect }) {
    const { layer, log } = yield* shared
    const outcome = yield* pay().pipe(Effect.provide([layer, charges(log, receipt), confirmed]))
    yield* expect({ outcome, log }).toEqual({
      outcome: paid,
      log: ['save 1', 'charge order-7 pay/order-7/1/0', 'save 2', 'save 3'],
    })
  })

  it('Should_RepeatTheWriteWithTheSameKey_When_TheProcessDiedBeforeItsAnswer', function*({ expect }) {
    const { layer, log } = yield* shared
    const sent = yield* Deferred.make<void>()
    const unanswered = Effect.andThen(Deferred.succeed(sent, undefined), Effect.never)
    yield* Effect.forkScoped(pay().pipe(Effect.provide([layer, charges(log, unanswered), confirmed])))
    yield* Deferred.await(sent)
    const outcome = yield* pay().pipe(Effect.provide([layer, charges(log, receipt), confirmed]))
    yield* expect({ outcome, log }).toEqual({
      outcome: paid,
      log: ['save 1', 'charge order-7 pay/order-7/1/0', 'charge order-7 pay/order-7/1/0', 'save 2', 'save 3'],
    })
  })

  it('Should_StartTheSavedWrite_When_TheProcessDiedRightAfterSaving', function*({ expect }) {
    const { layer, log, store } = yield* shared
    const saved = yield* Deferred.make<void>()
    const diesAfterSaving = Layer.succeed(Store, {
      load: store.load,
      save: (checkpoint: Checkpoint, expected: number) =>
        Effect.andThen(
          Effect.andThen(store.save(checkpoint, expected), Deferred.succeed(saved, undefined)),
          Effect.never,
        ),
    })
    yield* Effect.forkScoped(pay().pipe(Effect.provide([diesAfterSaving, charges(log, receipt), confirmed])))
    yield* Deferred.await(saved)
    const before = [...log]
    const outcome = yield* pay().pipe(Effect.provide([layer, charges(log, receipt), confirmed]))
    yield* expect({ outcome, before, log }).toEqual({
      outcome: paid,
      before: [],
      log: ['charge order-7 pay/order-7/1/0', 'save 2', 'save 3'],
    })
  })

  it('Should_FailWithAConflictAndStartNothing_When_AnotherProcessSavedFirst', function*({ expect }) {
    const { layer, log } = yield* shared
    const answer = yield* Deferred.make<void>()
    const waiting = Effect.andThen(Deferred.await(answer), receipt)
    const confirmations: Array<string> = []
    const slow = yield* Effect.forkScoped(
      Effect.result(
        pay().pipe(Effect.provide([
          layer,
          charges(log, waiting),
          Confirm.readLayer(() =>
            Effect.sync(() => {
              confirmations.push('slow')
              return Confirmed.make({})
            })
          ),
        ])),
      ),
    )
    yield* TestClock.adjust('1 millis')
    const winner = yield* pay().pipe(Effect.provide([layer, charges(log, receipt), confirmed]))
    yield* Deferred.succeed(answer, undefined)
    const loser = yield* Fiber.join(slow)
    yield* expect({ winner, loser, confirmations }).toEqual({
      winner: paid,
      loser: Result.fail(RevisionConflict.make({ id: 'pay/order-7', expected: 1 })),
      confirmations: [],
    })
  })

  it('Should_AnswerWithoutWorking_When_TheRunHasFinished', function*({ expect }) {
    const { layer, log } = yield* shared
    const run = pay().pipe(Effect.provide([layer, charges(log, receipt), confirmed]))
    yield* run
    const work = log.length
    const again = yield* run
    yield* expect({ again, extra: log.length - work }).toEqual({ again: paid, extra: 0 })
  })

  it('Should_HandDecideOneWinner_When_TheWriteAndTheTimerAnswerInTheSameInstant', function*({ expect }) {
    const { layer, log } = yield* shared
    const answersAtTheDeadline = charges(log, Effect.delay(receipt, '1 second'))
    const run = yield* Effect.forkScoped(race.pipe(Effect.provide([layer, answersAtTheDeadline, confirmedLater])))
    yield* TestClock.adjust('1 second')
    yield* TestClock.adjust('1 second')
    const { winners } = yield* Fiber.join(run)
    yield* expect({ winners: winners.length, log }).toEqual({
      winners: 1,
      log: ['save 1', 'charge order-7 race/1/0', 'save 2', 'save 3'],
    })
  })

  it('Should_StopTheLoserAtOnce_When_TheMachineGoesOn', function*({ expect }) {
    const { layer, log } = yield* shared
    const hanging = Effect.onInterrupt(Effect.never, () => Effect.sync(() => log.push('charge stopped')))
    const run = yield* Effect.forkScoped(race.pipe(Effect.provide([layer, charges(log, hanging), confirmedLater])))
    yield* TestClock.adjust('1 second')
    yield* TestClock.adjust('1 second')
    yield* expect({ outcome: yield* Fiber.join(run), log }).toEqual({
      outcome: Raced.make({ winners: ['Deadline'] }),
      log: ['save 1', 'charge order-7 race/1/0', 'save 2', 'charge stopped', 'save 3'],
    })
  })

  it('Should_StopTheWrite_When_TheTimerWins', function*({ expect }) {
    const { layer, log } = yield* shared
    const stopped = yield* Deferred.make<void>()
    const hanging = Effect.onInterrupt(Effect.never, () => Deferred.succeed(stopped, undefined))
    const run = yield* Effect.forkScoped(pay().pipe(Effect.provide([layer, charges(log, hanging), confirmed])))
    yield* TestClock.adjust('1 second')
    yield* Deferred.await(stopped)
    yield* expect({ outcome: yield* Fiber.join(run), log }).toEqual({
      outcome: Unpaid.make({ why: 'late' }),
      log: ['save 1', 'charge order-7 pay/order-7/1/0', 'save 2'],
    })
  })

  it('Should_IgnoreTheTimer_When_TheEventWins', function*({ expect }) {
    const { layer, log } = yield* shared
    const cancelled = Stream.succeed(Cancelled.make({}))
    const outcome = yield* pay(1, cancelled).pipe(Effect.provide([layer, charges(log, Effect.never), confirmed]))
    yield* TestClock.adjust('1 minute')
    yield* expect({ outcome, log }).toEqual({
      outcome: Unpaid.make({ why: 'cancelled' }),
      log: ['save 1', 'charge order-7 pay/order-7/1/0', 'save 2'],
    })
  })

  it('Should_KeepTheOriginalDeadline_When_TheRunIsResumed', function*({ expect }) {
    const { layer, log } = yield* shared
    const run = pay().pipe(Effect.provide([layer, charges(log, Effect.never), confirmed]))
    const killed = yield* Effect.forkScoped(run)
    yield* TestClock.adjust('600 millis')
    yield* Fiber.interrupt(killed)
    yield* Effect.forkScoped(run)
    yield* TestClock.adjust('399 millis')
    yield* Effect.andThen(roundTrip, roundTrip)
    const early = log.length
    yield* TestClock.adjust('1 millis')
    yield* Effect.andThen(roundTrip, roundTrip)
    yield* expect({ early, late: log.slice(early) }).toEqual({ early: 3, late: ['save 2'] })
  })

  it('Should_InterruptTheWork_When_TheCallerStops', function*({ expect }) {
    const { layer, log } = yield* shared
    const started = yield* Deferred.make<void>()
    const stopped = yield* Deferred.make<void>()
    const hanging = Effect.andThen(Deferred.succeed(started, undefined), Effect.never).pipe(
      Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
    )
    const run = yield* Effect.forkChild(pay().pipe(Effect.provide([layer, charges(log, hanging), confirmed])))
    yield* Deferred.await(started)
    yield* Fiber.interrupt(run)
    yield* expect(yield* Deferred.poll(stopped)).toSatisfy(Option.isSome, 'the write was interrupted')
  })

  it('Should_RefuseTheSavedStep_When_AnotherVersionSavedItOrItIsDamaged', function*({ expect }) {
    const { layer, log, store } = yield* shared
    yield* pay().pipe(Effect.provide([layer, charges(log, receipt), confirmed]))
    const services = Layer.mergeAll(layer, charges(log, receipt), confirmed)
    const version = yield* Effect.flip(pay(2).pipe(Effect.provide(services)))
    yield* store.save(
      { id: 'pay/order-7', revision: 4, body: '{"version":1,"nextTransitionIndex":3,"snapshot":{}}' },
      3,
    )
    const damaged = yield* Effect.flip(pay().pipe(Effect.provide(services)))
    yield* expect([version, damaged].map(Schema.is(CheckpointRefused))).toEqual([true, true])
  })

  it('Should_EndWithTheDefect_When_WriteDies', function*({ expect }) {
    const { layer, log } = yield* shared
    const boom = new Error('boom')
    const cause = yield* Effect.flip(
      Effect.sandbox(pay().pipe(Effect.provide([layer, charges(log, Effect.die(boom)), confirmed]))),
    )
    yield* expect(Cause.findDefect(cause)).toEqual(Result.succeed(boom))
  })
})
