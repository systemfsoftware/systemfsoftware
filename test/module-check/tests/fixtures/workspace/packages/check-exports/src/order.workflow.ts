import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema as S } from 'effect'

export class Settle extends S.TaggedClass<Settle>()('Settle', { total: S.Number, paid: S.Number }) {}

export class Settled extends S.TaggedClass<Settled>()('Settled', {}) {}
export class Short extends S.TaggedClass<Short>()('Short', { missing: S.Number }) {}
export const Outcome = S.Union([Settled, Short])
export type Outcome = typeof Outcome.Type

export class Overpaid extends S.TaggedError<Overpaid>()('Overpaid', { extra: S.Number }) {}

export const missingFrom = (command: Settle): number => command.total - command.paid

export const settleOrder = Workflow.make({
  name: 'order.settle',
  command: Settle,
  decision: Outcome,
  error: Overpaid,
  decide: (command) =>
    Match.value(missingFrom(command)).pipe(
      Match.when(0, () => Result.succeed(new Settled({}))),
      Match.when((missing) => missing < 0, (missing) => Result.fail(new Overpaid({ extra: -missing }))),
      Match.orElse((missing) => Result.succeed(new Short({ missing }))),
    ),
})
