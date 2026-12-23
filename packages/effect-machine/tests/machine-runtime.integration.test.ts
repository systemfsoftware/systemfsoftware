import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import {
  Cause,
  Clock,
  Context,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Match,
  Result,
  Schema,
  Stream,
} from 'effect'
import { TestClock } from 'effect/testing'

const Feature = makeFeature({ it })

const Answer = Schema.TaggedStruct('Answered', { value: Schema.String })
const Done = Schema.TaggedStruct('Done', { value: Schema.String })
const Failed = Schema.TaggedStruct('Failed', { detail: Schema.String })
const Tick = Schema.TaggedStruct('Tick', {})

const AnswerTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/tests/AnswerDecision')
type AnswerTypeId = typeof AnswerTypeId

class Accepted extends Schema.TaggedClass<Accepted, { readonly brand: unique symbol }>()('Accepted', {
  value: Schema.String,
}) {
  readonly [AnswerTypeId] = AnswerTypeId
}

class Refused extends Schema.TaggedClass<Refused, { readonly brand: unique symbol }>()('Refused', {}) {
  readonly [AnswerTypeId] = AnswerTypeId
}

const answerDecision = Workflow.make({
  command: Answer,
  decision: Schema.Union([Accepted, Refused]),
  error: Schema.Never,
  decide: (answer: typeof Answer.Type) =>
    Result.succeed(answer.value.length > 0 ? Accepted.make({ value: answer.value }) : Refused.make({})),
})

class Greeter extends Machine.Service<Greeter, {
  readonly greet: () => Effect.Effect<typeof Answer.Type, never>
}>()('@systemfsoftware/effect-machine/tests/Greeter') {}

class Step extends Machine.Service<Step, {
  readonly read: (n: number) => Effect.Effect<typeof Answer.Type, never>
}>()('@systemfsoftware/effect-machine/tests/Step') {}

const Asking = Schema.TaggedStruct('Asking', {})

const greeterMachine = Machine.make({
  outcomes: [Done, Failed],
  start: (_input: undefined) => Asking.make({}),
  states: {
    Asking: Machine.work(Asking, {
      run: () => Greeter.calls.greet(),
      answer: Answer,
      within: () => Duration.seconds(1),
      decide: {
        workflow: answerDecision,
        command: (_state, answer) => answer,
      },
      on: {
        Accepted: (_state, decision) => Done.make({ value: decision.value }),
        Refused: () => Failed.make({ detail: 'empty answer' }),
        Undecodable: (_state, fact) => Failed.make({ detail: fact.message }),
        TimedOut: () => Failed.make({ detail: 'timed out' }),
      },
    }),
  },
})

const Waiting = Schema.TaggedStruct('Waiting', {})
const Expired = Schema.TaggedStruct('Expired', {})

const failureText = <A>(exit: Exit.Exit<A>) =>
  Exit.match(exit, {
    onSuccess: () => 'succeeded',
    onFailure: (cause) => String(Cause.squash(cause)),
  })

const waitingMachine = Machine.make({
  outcomes: [Expired],
  start: (_input: undefined) => Waiting.make({}),
  states: {
    Waiting: Machine.wait(Waiting, {
      signals: [Tick],
      within: () => Duration.seconds(1),
      on: {
        Tick: () => Expired.make({}),
        TimedOut: () => Expired.make({}),
      },
    }),
  },
})

Feature('Running a machine until it settles, expires or is interrupted')
  .withScenarioLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'A live service receiver is bound to the object that implements the method',
      Gherkin.Do.pipe(
        When('the greeter runs with a plain object that reads its own prefix')(
          'outcome',
          () => {
            const live = {
              prefix: 'hello',
              greet() {
                return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
              },
            }
            return Machine.run(greeterMachine, {
              input: undefined,
              signals: Stream.empty,
              layer: Greeter.layer(live),
            })
          },
        ),
        Then('the greeter answers with the value read from its receiver')((s, expect) =>
          expect(s.outcome).toEqual(Done.make({ value: 'hello-world' }))
        ),
      ),
    )

    scenario(
      'A service layer copies prototype methods from a class instance',
      Gherkin.Do.pipe(
        When('the greeter runs with a class instance')(
          'outcome',
          () => {
            class LiveGreeter {
              readonly prefix = 'class'

              greet() {
                return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
              }
            }
            return Machine.run(greeterMachine, {
              input: undefined,
              signals: Stream.empty,
              layer: Greeter.layer(new LiveGreeter()),
            })
          },
        ),
        Then('the class method answers with its instance value')((s, expect) =>
          expect(s.outcome).toEqual(Done.make({ value: 'class-world' }))
        ),
      ),
    )

    scenario(
      'A service layer not made by Machine.Service.layer fails naming the requirement',
      Gherkin.Do.pipe(
        When('a forged service layer is given to the greeter')(
          'failure',
          () =>
            Effect.gen(function*() {
              const context = yield* Effect.scoped(
                Layer.build(Greeter.layer({ greet: () => Effect.succeed(Answer.make({ value: 'valid' })) })),
              )
              const forged = Layer.succeed(Greeter, Object.assign({}, Context.get(context, Greeter)))
              const exit = yield* Effect.exit(
                Machine.run(greeterMachine, {
                  input: undefined,
                  signals: Stream.empty,
                  layer: forged,
                }),
              )
              return failureText(exit)
            }),
        ),
        Then('the failure names the Machine.Service.layer requirement')((s, expect) =>
          expect(s.failure).toContain('Machine.Service.layer')
        ),
      ),
    )

    scenario(
      'A dying signal stream fails the run with its defect',
      Gherkin.Do.pipe(
        When('the waiting machine reads a stream that dies at once')(
          'failure',
          () =>
            Effect.map(
              Effect.exit(
                Machine.run(waitingMachine, {
                  input: undefined,
                  signals: Stream.fromEffect(Effect.die(new Error('signal-stream-defect'))),
                  layer: Layer.empty,
                }),
              ),
              failureText,
            ),
        ),
        Then('the failure carries the stream defect')((s, expect) =>
          expect(s.failure).toContain('signal-stream-defect')
        ),
      ),
    )

    scenario(
      'A signal stream that dies after a signal still fails the run with its defect',
      Gherkin.Do.pipe(
        When('the waiting machine reads a signal and then a dying stream')(
          'failure',
          () =>
            Effect.gen(function*() {
              const Staying = Schema.TaggedStruct('Staying', {})
              const Choice = Schema.TaggedStruct('Choice', {})
              const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
              const step = Machine.wait(Staying, {
                signals: [Choice],
                within: () => Duration.seconds(1),
                on: {
                  Choice: () => Staying.make({}),
                  TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
                },
              })
              const machine = Machine.make({
                outcomes: [Expired],
                start: (_input: undefined) => Staying.make({}),
                states: { Staying: step },
              })
              const fiber = yield* Effect.forkChild(
                Effect.exit(
                  Machine.run(machine, {
                    input: undefined,
                    signals: Stream.concat(
                      Stream.fromEffect(Effect.sleep(Duration.millis(10)).pipe(Effect.as(Choice.make({})))),
                      Stream.fromEffect(Effect.die(new Error('signal-stream-defect-after-signal'))),
                    ),
                    layer: Layer.empty,
                  }),
                ),
              )
              yield* TestClock.adjust(Duration.millis(10))
              return failureText(yield* Fiber.join(fiber))
            }),
        ),
        Then('the failure carries the later stream defect')((s, expect) =>
          expect(s.failure).toContain('signal-stream-defect-after-signal')
        ),
      ),
    )

    scenario(
      'A work state that transitions to itself runs its work again',
      Gherkin.Do.pipe(
        When('a work state asks for its next value until the value reaches two')(
          'result',
          () => {
            const Would = Schema.TaggedStruct('Would', { n: Schema.Finite })
            const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
            const Finished = Schema.TaggedStruct('Finished', { value: Schema.String })
            const runs: Array<number> = []
            const step = Machine.work(Would, {
              run: ({ n }) => Step.calls.read(n),
              answer: Answer,
              within: () => Duration.millis(100),
              decide: { workflow: answerDecision, command: (_state, answer) => answer },
              on: {
                Accepted: (_state, decision) =>
                  Match.value(Number(decision.value) < 2).pipe(
                    Match.when(true, () => Would.make({ n: Number(decision.value) + 1 })),
                    Match.when(false, () => Finished.make({ value: decision.value })),
                    Match.exhaustive,
                  ),
                Refused: () => Expired.make({ at: -1 }),
                Undecodable: () => Expired.make({ at: -2 }),
                TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
              },
            })
            const machine = Machine.make({
              outcomes: [Expired, Finished],
              start: (_input: undefined) => Would.make({ n: 0 }),
              states: { Would: step },
            })
            return Effect.map(
              Machine.run(machine, {
                input: undefined,
                signals: Stream.empty,
                layer: Step.layer({
                  read: (n) =>
                    Effect.sync(() => {
                      runs.push(n)
                      return Answer.make({ value: String(n) })
                    }),
                }),
              }),
              (outcome) => ({ outcome, runs, finished: Finished.make({ value: '2' }) }),
            )
          },
        ),
        Then('the work runs for zero, one and two before finishing')((s, expect) =>
          expect({ outcome: s.result.outcome, runs: s.result.runs }).toEqual({
            outcome: s.result.finished,
            runs: [0, 1, 2],
          })
        ),
      ),
    )

    scenario(
      'A wait state that transitions to itself restarts its deadline',
      Gherkin.Do.pipe(
        When('a waiting state receives a signal and waits again')(
          'result',
          () => {
            const Wait = Schema.TaggedStruct('Wait', {})
            const Sig = Schema.TaggedStruct('Sig', {})
            const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
            const step = Machine.wait(Wait, {
              signals: [Sig],
              within: () => Duration.millis(100),
              on: {
                Sig: () => Wait.make({}),
                TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
              },
            })
            const machine = Machine.make({
              outcomes: [Expired],
              start: (_input: undefined) => Wait.make({}),
              states: { Wait: step },
            })
            return Effect.gen(function*() {
              const startedAt = yield* Clock.currentTimeMillis
              const fiber = yield* Effect.forkChild(
                Machine.run(machine, {
                  input: undefined,
                  signals: Stream.fromEffect(Effect.sleep(Duration.millis(40)).pipe(Effect.as(Sig.make({})))),
                  layer: Layer.empty,
                }),
              )
              yield* TestClock.adjust(Duration.millis(40))
              yield* TestClock.adjust(Duration.millis(100))
              const outcome = yield* Fiber.join(fiber)
              return { outcome, expected: Expired.make({ at: startedAt + 140 }) }
            })
          },
        ),
        Then('the deadline expires forty milliseconds after the signal')((s, expect) =>
          expect(s.result.outcome).toEqual(s.result.expected)
        ),
      ),
    )

    scenario(
      'A wait state with an infinite deadline fails naming the state',
      Gherkin.Do.pipe(
        When('a waiting state declares an infinite deadline')(
          'failure',
          () => {
            const Wait = Schema.TaggedStruct('Wait', {})
            const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
            const step = Machine.wait(Wait, {
              signals: [],
              within: () => Duration.infinity,
              on: {
                TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
              },
            })
            const machine = Machine.make({
              outcomes: [Expired],
              start: (_input: undefined) => Wait.make({}),
              states: { Wait: step },
            })
            return Effect.map(
              Effect.exit(
                Machine.run(machine, {
                  input: undefined,
                  signals: Stream.empty,
                  layer: Layer.empty,
                }),
              ),
              failureText,
            )
          },
        ),
        Then('the failure names the wait state and says the deadline is not finite')((s, expect) =>
          expect({ namesWait: s.failure.includes('Wait'), namesFinite: s.failure.includes('not finite') }).toEqual({
            namesWait: true,
            namesFinite: true,
          })
        ),
      ),
    )

    scenario(
      'A work state with an infinite deadline fails naming the state',
      Gherkin.Do.pipe(
        When('a work state declares an infinite deadline')(
          'failure',
          () => {
            const Would = Schema.TaggedStruct('Would', {})
            const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
            const step = Machine.work(Would, {
              run: () => Step.calls.read(0),
              answer: Answer,
              within: () => Duration.infinity,
              decide: { workflow: answerDecision, command: (_state, answer) => answer },
              on: {
                Accepted: () => Expired.make({ at: 0 }),
                Refused: () => Expired.make({ at: 0 }),
                Undecodable: () => Expired.make({ at: 0 }),
                TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
              },
            })
            const machine = Machine.make({
              outcomes: [Expired],
              start: (_input: undefined) => Would.make({}),
              states: { Would: step },
            })
            return Effect.map(
              Effect.exit(
                Machine.run(machine, {
                  input: undefined,
                  signals: Stream.empty,
                  layer: Step.layer({ read: () => Effect.succeed(Answer.make({ value: 'x' })) }),
                }),
              ),
              failureText,
            )
          },
        ),
        Then('the failure names the work state and says the deadline is not finite')((s, expect) =>
          expect({ namesWould: s.failure.includes('Would'), namesFinite: s.failure.includes('not finite') }).toEqual({
            namesWould: true,
            namesFinite: true,
          })
        ),
      ),
    )

    scenario(
      'Interrupting a run interrupts the signal stream',
      Gherkin.Do.pipe(
        When('a waiting run is interrupted while its signal stream is pending')(
          'events',
          () =>
            Effect.gen(function*() {
              const events: Array<string> = []
              const started = yield* Deferred.make<void>()
              const signals = Stream.fromEffect(
                Effect.gen(function*() {
                  yield* Deferred.succeed(started, undefined)
                  return yield* Effect.never
                }).pipe(
                  Effect.onInterrupt(() =>
                    Effect.sync(() => {
                      events.push('stream-interrupted')
                    })
                  ),
                ),
              )
              const fiber = yield* Effect.forkChild(
                Machine.run(waitingMachine, {
                  input: undefined,
                  signals,
                  layer: Layer.empty,
                }),
              )
              yield* Deferred.await(started)
              yield* Fiber.interrupt(fiber)
              return events
            }),
        ),
        Then('the signal stream is interrupted')((s, expect) => expect(s.events).toEqual(['stream-interrupted'])),
      ),
    )
  })
