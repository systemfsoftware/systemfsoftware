import { Machine, MemoryStore, Program, Web, Workflow } from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

import { declared, program } from './samples/Program.fixture.js'
import { invoice, sales } from './samples/Shop.fixture.js'

class Ledger extends Context.Service<Ledger, { readonly charge: Effect.Effect<void> }>()(
  '@systemfsoftware/effect-machine/test-types/program-surface.tst/Ledger',
) {}

const Measuring = Schema.TaggedStruct('Measuring', {})
const Resting = Schema.TaggedStruct('Resting', {})
const Measured = Schema.TaggedStruct('Measured', { celsius: Schema.Finite })
const Melted = Schema.TaggedStruct('Melted', {})
const Wake = Schema.TaggedStruct('Wake', {})

class Judge extends Schema.TaggedClass<Judge, { readonly brand: unique symbol }>()('Judge', {
  celsius: Schema.Finite,
}) {}
class Cool extends Schema.TaggedClass<Cool, { readonly brand: unique symbol }>()('Cool', {
  celsius: Schema.Finite,
}) {}
class TooWarm extends Schema.TaggedClass<TooWarm, { readonly brand: unique symbol }>()('TooWarm', {
  degreesOver: Schema.Finite,
}) {}

const judge = Workflow.make({
  name: 'fridge.judge',
  command: Judge,
  decision: Schema.Union([Cool, TooWarm]),
  error: Schema.Never,
  decide: ({ celsius }) =>
    Result.succeed(celsius > 7 ? TooWarm.make({ degreesOver: celsius - 7 }) : Cool.make({ celsius })),
})

class Thermometer extends Machine.Service<Thermometer, {
  readonly read: () => Effect.Effect<typeof Measured.Type>
}>()('@systemfsoftware/effect-machine/test-types/program-surface.tst/Thermometer') {}

const rest = () => Resting.make({})
const start = ({ celsius }: { readonly celsius: number }) => celsius > 7 ? Measuring.make({}) : rest()
const measuring = Machine.work(Measuring, {
  run: () => Thermometer.calls.read(),
  answer: Measured,
  within: () => '20 seconds',
  decide: { workflow: judge, command: (_, { celsius }) => Judge.make({ celsius }) },
  on: { Cool: rest, TooWarm: rest, Undecodable: rest, TimedOut: rest },
})

const watch = Machine.make({
  outcomes: [],
  start,
  states: {
    Measuring: measuring,
    Resting: Machine.wait(Resting, {
      signals: [],
      within: () => '1 minute',
      on: { TimedOut: () => Measuring.make({}) },
    }),
  },
})

const canEnd = Machine.make({
  outcomes: [Melted],
  start,
  states: {
    Measuring: measuring,
    Resting: Machine.wait(Resting, { signals: [], within: () => '1 minute', on: { TimedOut: () => Melted.make({}) } }),
  },
})

const waitsForAWake = Machine.make({
  outcomes: [],
  start,
  states: {
    Measuring: measuring,
    Resting: Machine.wait(Resting, {
      signals: [Wake],
      within: () => '1 minute',
      on: { Wake: () => Measuring.make({}), TimedOut: () => Measuring.make({}) },
    }),
  },
})

const poll: Effect.Effect<void> = Effect.suspend(() => Effect.andThen(Effect.sleep(1000), poll))
const ledger = Layer.succeed(Ledger, { charge: Effect.void })
declare const thermometer: Layer.Layer<Thermometer>

const input = { celsius: 9 }
const watching = Program.make({ runs: { watch: Program.run({ machine: watch, input }) } })

describe('Program', () => {
  it('Should_Refuse_When_AHandWrittenLoopIsGiven', () => {
    expect(Program.make({ domain: sales })).type.toBe<typeof program>()
    expect(Program.make({ domain: poll })).type.toRaiseError()
    expect(Program.make({ runs: { poll } })).type.toRaiseError()
    expect(Program.run({ machine: poll, input })).type.toRaiseError()
  })

  it('Should_Refuse_When_TheProgramDoesNothing', () => {
    expect(Program.make({})).type.toRaiseError()
    expect(Program.make({ runs: {} })).type.toRaiseError('this program does nothing')
  })

  it('Should_Refuse_When_APartIsInNoDomain', () => {
    expect(Program.make({ domain: invoice })).type.toRaiseError(
      'is a part and not a domain; give it to Domain.make',
    )
  })

  it('Should_Refuse_When_AMachineCanEndOrWaitsForASignal', () => {
    expect(Program.run({ machine: watch, input })).type.toBe<Program.Run<Thermometer>>()
    expect(Program.run({ machine: canEnd, input })).type.toRaiseError('this machine can end')
    expect(Program.run({ machine: waitsForAWake, input })).type.toRaiseError('this machine waits for a signal')
  })

  it('Should_Refuse_When_AServiceIsMissingOrNothingAsksForIt', () => {
    expect(Program.layer({ program: watching, uses: thermometer })).type.toBe<Layer.Layer<never>>()
    expect(Program.layer({ program: watching, uses: Layer.empty })).type.toRaiseError('no layer gives this service')
    expect(Program.layer({ program: watching, uses: Layer.merge(thermometer, ledger) })).type.toRaiseError(
      'nothing asks for this service; remove its layer',
    )
    expect(Web.serve({ program: declared, uses: Layer.empty })).type.toRaiseError('no layer gives this service')
  })

  it('Should_Refuse_When_AMachineKeepsRunningOnAHostThatStops', () => {
    expect(Web.serve({ program: watching, uses: thermometer })).type.toRaiseError(
      'keeps running, and this host stops between requests',
    )
  })

  it('Should_BeNoEffectAndNoLayer_When_Declared', () => {
    expect(declared).type.not.toBeAssignableTo<Effect.Effect<object, object, object>>()
    expect(declared).type.not.toBeAssignableTo<Layer.Layer<never, object, object>>()
    expect(watching).type.not.toBeAssignableTo<Layer.Layer<never, object, object>>()
    expect(Web.serve({ program: declared, uses: MemoryStore.layer })).type.toBe<Web.Served>()
    expect(Web.serve).type.not.toBeCallableWith(poll, MemoryStore.layer)
  })
})
