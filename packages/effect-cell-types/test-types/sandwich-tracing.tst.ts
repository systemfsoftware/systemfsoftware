import { Cell, Sandwich } from '@systemfsoftware/effect-cell-types'
import { pipe } from 'effect'
import * as Effect from 'effect/Effect'
import { describe, expect, it } from 'tstyche'

import { acceptTaggedCommand } from '../tests/__fixtures__/accept-tagged-command.workflow.js'
import type { DecisionOne, DecisionTwo, TaggedCmd } from '../tests/__fixtures__/accept-tagged-command.workflow.js'
import type { CommandRefused } from '../tests/__fixtures__/Command.fixture.js'

interface Cmd {
  readonly value: number
}

type TaggedEncoded = (typeof TaggedCmd)['Encoded']
type DecisionOneEncoded = (typeof DecisionOne)['Encoded']
type DecisionTwoEncoded = (typeof DecisionTwo)['Encoded']
type CommandRefusedEncoded = (typeof CommandRefused)['Encoded']
type CommandRejectedEncoded = Sandwich.CommandRejected

declare const readTagged: (command: Cmd) => Effect.Effect<TaggedEncoded, never, never>

const answerTagged = {
  DecisionOne: (decision: DecisionOneEncoded) => Effect.succeed(decision.value),
  DecisionTwo: (decision: DecisionTwoEncoded) => Effect.succeed(decision.reason.length),
  CommandRefused: (refusal: CommandRefusedEncoded) => Effect.succeed(refusal.why.length),
  CommandRejected: (rejected: CommandRejectedEncoded) => Effect.succeed(rejected.issue.length),
}

describe('the named cell tracing option', () => {
  it('Should_AcceptFullAndMetricsOnly_When_TheOptionIsPassed', () => {
    expect(Sandwich.named).type.toBeCallableWith('cell.tracing', { tracing: 'full' })
    expect(Sandwich.named).type.toBeCallableWith('cell.tracing', { tracing: 'metrics-only' })
    expect(Sandwich.named).type.toBeCallableWith('cell.tracing', {
      boundaries: [0.001, 1],
      tracing: 'metrics-only',
    })
    expect(Sandwich.named).type.toBeCallableWith('cell.tracing', {})
    expect(Sandwich.named).type.not.toBeCallableWith('cell.tracing', { tracing: 'sampled' })
    expect<Sandwich.NamedCellTracing>().type.toBe<'full' | 'metrics-only'>()
  })

  it('Should_KeepTheCellType_When_TracingIsSelected', () => {
    const cell = pipe(
      Sandwich.named('cell.tracing', { tracing: 'metrics-only' }),
      Sandwich.read(readTagged),
      Sandwich.decide(acceptTaggedCommand, answerTagged),
      Sandwich.write,
    )
    expect(cell).type.toBe<Cell.Cell<Cmd, number, never, never> & { readonly phases: Sandwich.Phases }>()
  })

  it('Should_AcceptTheTracingOption_When_TheWriterIsConstructed', () => {
    expect(Sandwich.writer).type.toBeCallableWith('cell.tracing', { tracing: 'full' })
    expect(Sandwich.writer).type.toBeCallableWith('cell.tracing', { tracing: 'metrics-only' })
    expect(Sandwich.writer).type.toBeCallableWith('cell.tracing', {
      boundaries: [0.001, 1],
      tracing: 'metrics-only',
    })
    expect(Sandwich.writer).type.toBeCallableWith('cell.tracing', {})
    expect(Sandwich.writer).type.not.toBeCallableWith('cell.tracing', { tracing: 'sampled' })
  })
})
