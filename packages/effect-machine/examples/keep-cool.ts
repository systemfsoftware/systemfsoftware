import { NodeRuntime } from '@effect/platform-node'
import { Machine, Program, Workflow } from '@systemfsoftware/effect-machine'
import { Console, Effect, Layer, Match, Random, Result, Schema } from 'effect'

// What it can be doing. It never ends, so it has no outcomes.
const Measuring = Schema.TaggedStruct('Measuring', { fridge: Schema.String })
const Warning = Schema.TaggedStruct('Warning', { fridge: Schema.String, degreesOver: Schema.Finite })
const Resting = Schema.TaggedStruct('Resting', { fridge: Schema.String })

// What the outside can answer.
const Measured = Schema.TaggedStruct('Measured', { celsius: Schema.Finite })
const Rang = Schema.TaggedStruct('Rang', {})
const Jammed = Schema.TaggedStruct('Jammed', {})
const BellAnswer = Schema.Union([Rang, Jammed])

// The rules: how warm is too warm, and when a warning counts as given.
class JudgeWarmth extends Schema.TaggedClass<JudgeWarmth, { readonly brand: unique symbol }>()('JudgeWarmth', {
  celsius: Schema.Finite,
}) {}
class Cool extends Schema.TaggedClass<Cool, { readonly brand: unique symbol }>()('Cool', {
  celsius: Schema.Finite,
}) {}
class TooWarm extends Schema.TaggedClass<TooWarm, { readonly brand: unique symbol }>()('TooWarm', {
  degreesOver: Schema.Finite,
}) {}
const judgeWarmth = Workflow.make({
  name: 'fridge.judge_warmth',
  command: JudgeWarmth,
  decision: Schema.Union([Cool, TooWarm]),
  error: Schema.Never,
  decide: ({ celsius }) =>
    Match.value(celsius > 7).pipe(
      Match.when(true, () => Result.succeed(TooWarm.make({ degreesOver: celsius - 7 }))),
      Match.when(false, () => Result.succeed(Cool.make({ celsius }))),
      Match.exhaustive,
    ),
})

class JudgeWarning extends Schema.TaggedClass<JudgeWarning, { readonly brand: unique symbol }>()('JudgeWarning', {
  answer: BellAnswer,
}) {}
class Warned extends Schema.TaggedClass<Warned, { readonly brand: unique symbol }>()('Warned', {}) {}
class NobodyWarned extends Schema.TaggedError<NobodyWarned, { readonly brand: unique symbol }>()('NobodyWarned', {}) {}
const judgeWarning = Workflow.make({
  name: 'fridge.judge_warning',
  command: JudgeWarning,
  decision: Warned,
  error: NobodyWarned,
  decide: ({ answer }) =>
    Match.value(answer).pipe(
      Match.tag('Rang', () => Result.succeed(Warned.make({}))),
      Match.tag('Jammed', () => Result.fail(NobodyWarned.make({}))),
      Match.exhaustive,
    ),
})

// What it asks the outside. Only the machine can call these.
class Thermometer extends Machine.Service<Thermometer, {
  readonly read: (fridge: string) => Effect.Effect<typeof Measured.Type>
}>()('fridge/Thermometer') {}
class Bell extends Machine.Service<Bell, {
  readonly ring: (text: string) => Effect.Effect<typeof BellAnswer.Type>
}>()('fridge/Bell') {}

interface Watched {
  readonly fridge: string
}

const rest = ({ fridge }: Watched) => Resting.make({ fridge })

const watch = Machine.make({
  outcomes: [],
  start: ({ fridge }: Watched) => Measuring.make({ fridge }),
  states: {
    Measuring: Machine.work(Measuring, {
      run: ({ fridge }) => Thermometer.calls.read(fridge),
      answer: Measured,
      within: () => '20 seconds',
      decide: { workflow: judgeWarmth, command: (_, { celsius }) => JudgeWarmth.make({ celsius }) },
      on: {
        Cool: rest,
        TooWarm: ({ fridge }, { degreesOver }) => Warning.make({ fridge, degreesOver }),
        Undecodable: rest,
        TimedOut: rest,
      },
    }),
    Warning: Machine.work(Warning, {
      run: ({ degreesOver, fridge }) => Bell.calls.ring(`The ${fridge} fridge is ${degreesOver} degrees too warm`),
      answer: BellAnswer,
      within: () => '5 seconds',
      decide: { workflow: judgeWarning, command: (_, answer) => JudgeWarning.make({ answer }) },
      on: { Warned: rest, NobodyWarned: (state) => state, Undecodable: rest, TimedOut: (state) => state },
    }),
    Resting: Machine.wait(Resting, {
      signals: [],
      within: () => '1 second',
      on: { TimedOut: ({ fridge }) => Measuring.make({ fridge }) },
    }),
  },
})

// The whole program. It names no host, no thermometer and no bell.
const keepCool = Program.make({ runs: { watch: Program.run({ machine: watch, input: { fridge: 'kitchen' } }) } })

const uses = Layer.merge(
  Thermometer.layer({
    read: () => Effect.map(Random.nextIntBetween(4, 12), (celsius) => Measured.make({ celsius })),
  }),
  Bell.layer({ ring: (text) => Effect.as(Console.log(text), Rang.make({})) }),
)

NodeRuntime.runMain(Layer.launch(Program.layer({ program: keepCool, uses })))
