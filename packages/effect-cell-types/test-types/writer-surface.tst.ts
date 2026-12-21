import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { pipe } from 'effect'
import * as Effect from 'effect/Effect'
import { describe, expect, it } from 'tstyche'

import { PrintReport } from '../tests/__fixtures__/print-report.schema.js'

interface Order {
  readonly lines: number
}

interface Offline {
  readonly offline: true
}

interface Closed {
  readonly closed: true
}

declare const readEncoded: (order: Order) => Effect.Effect<(typeof PrintReport)['Encoded'], Offline, never>
declare const readWrong: (order: Order) => Effect.Effect<{ readonly lines: string }, never, never>

describe('Sandwich.writer', () => {
  it('Should_JoinReadAndHandlerChannels_When_WritingADecodedCommand', () => {
    const cell = pipe(
      Sandwich.writer('report.printed'),
      Sandwich.read(readEncoded),
      Sandwich.decode(PrintReport, {
        Decoded: (command) => Effect.succeed(command.lines),
        CommandRejected: () => Effect.fail<Closed>({ closed: true }),
      }),
      Sandwich.write,
    )
    expect(cell.run).type.toBe<(input: Order) => Effect.Effect<number, Offline | Closed, never>>()
    expect(cell.phases).type.toBe<Sandwich.WriterPhases>()
  })

  it('Should_JoinTheSameChannels_When_DecodeIsDataFirst', () => {
    const readStage = pipe(Sandwich.writer('report.printed'), Sandwich.read(readEncoded))
    const decoded = Sandwich.decode(readStage, PrintReport, {
      Decoded: (command) => Effect.succeed(command.lines),
      CommandRejected: () => Effect.fail<Closed>({ closed: true }),
    })
    expect(Sandwich.write(decoded).run).type.toBe<(input: Order) => Effect.Effect<number, Offline | Closed, never>>()
  })

  it('Should_RefuseTheChain_When_ReadDoesNotYieldTheEncodedCommand', () => {
    const answer = { Decoded: () => Effect.void, CommandRejected: () => Effect.void }
    expect(pipe(Sandwich.writer('report.printed'), Sandwich.read(readWrong), Sandwich.decode(PrintReport, answer))).type
      .toBe<Sandwich.ReadNotEncoded>()
  })

  it('Should_RefuseTheRecord_When_AHandlerIsMissing', () => {
    expect(Sandwich.decode).type.not.toBeCallableWith(PrintReport, { Decoded: () => Effect.void })
  })
})
