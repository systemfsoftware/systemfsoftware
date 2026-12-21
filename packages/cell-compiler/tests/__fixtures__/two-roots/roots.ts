import { Sandwich, Workflow as CellWorkflow } from '@systemfsoftware/effect-cell-types'
import { Effect, pipe } from 'effect'
import * as Result from 'effect/Result'
import { FirstDecision, FirstDecisionError, SecondDecision, SecondDecisionError, TwoRootsCommand } from './schema.js'

const uppercase = (value: string): string => value.toUpperCase()

export const first = CellWorkflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> =>
    Result.succeed(FirstDecision.make({ value: uppercase(command.value) })),
})

export const second = CellWorkflow.make({
  command: TwoRootsCommand,
  decision: SecondDecision,
  error: SecondDecisionError,
  decide: (command): Result.Result<SecondDecision, SecondDecisionError> =>
    Result.succeed(SecondDecision.make({ value: command.value })),
})

export const shell = pipe(
  Sandwich.named('cell.two.roots'),
  Sandwich.read((command: { readonly value: string }) =>
    Effect.succeed({ _tag: 'TwoRootsCommand' as const, value: command.value })
  ),
  Sandwich.decide(first, {
    FirstDecision: (decision: (typeof FirstDecision)['Encoded']) => Effect.succeed(decision.value),
    FirstDecisionError: (error: (typeof FirstDecisionError)['Encoded']) => Effect.succeed(error.message),
    CommandRejected: (rejected: Sandwich.CommandRejected) => Effect.succeed(rejected.issue),
  }),
  Sandwich.write,
)
