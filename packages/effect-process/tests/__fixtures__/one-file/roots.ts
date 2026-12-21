import { Sandwich, Workflow } from '@systemfsoftware/effect-cell-types'
import { Process } from '@systemfsoftware/effect-process'
import { Effect, pipe, Result, Schema } from 'effect'
import { createMachine } from 'xstate'

class Command extends Schema.TaggedClass<Command, { readonly brand: unique symbol }>()('OneFileCommand', {
  value: Schema.String,
}) {
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

const DecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-process/OneFileDecision')
type DecisionTypeId = typeof DecisionTypeId

export class Decision extends Schema.TaggedClass<Decision, { readonly brand: unique symbol }>()('OneFileDecision', {
  value: Schema.String,
}) {
  readonly [DecisionTypeId] = DecisionTypeId
}

export class DecisionError extends Schema.TaggedError<DecisionError, { readonly brand: unique symbol }>()(
  'OneFileDecisionError',
  { message: Schema.String },
) {
  readonly [DecisionTypeId] = DecisionTypeId
}

const helper = (value: string): string => value.toUpperCase()

export const decision = Workflow.make({
  command: Command,
  decision: Decision,
  error: DecisionError,
  decide: (command): Result.Result<Decision, DecisionError> =>
    Result.succeed(Decision.make({ value: helper(command.value) })),
})

export const shell = pipe(
  Sandwich.named('process.one-file'),
  Sandwich.read((command: { readonly value: string }) =>
    Effect.succeed({ _tag: 'OneFileCommand' as const, value: command.value })
  ),
  Sandwich.decide(decision, {
    OneFileDecision: (value: (typeof Decision)['Encoded']) => Effect.succeed(value.value),
    OneFileDecisionError: (error: (typeof DecisionError)['Encoded']) => Effect.succeed(error.message),
    CommandRejected: (rejected: Sandwich.CommandRejected) => Effect.succeed(rejected.issue),
  }),
  Sandwich.write,
)

export const process = Process.make(createMachine({
  id: 'one-file-process',
  version: 'v1',
  initial: 'idle',
  states: {
    idle: { on: { Started: { target: 'done' } } },
    done: { type: 'final' },
  },
}))
