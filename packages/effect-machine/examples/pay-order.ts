import { Machine } from '@systemfsoftware/effect-machine'
import { Match, Schema } from 'effect'

// What it can be doing, and how it can end.
const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { reason: Schema.Literals(['declined', 'late']) })

// What it can do, and what each answers.
export const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
export const Declined = Schema.TaggedStruct('Declined', {})
export const Charge = Machine.write({
  tag: 'Charge',
  input: Schema.Struct({ order: Schema.String }),
  fact: Schema.Union([Charged, Declined]),
})
const Deadline = Machine.timer('Deadline')

export const payOrder = ({ order, startedAt }: { readonly order: string; readonly startedAt: number }) =>
  Machine.run({
    id: `pay/${order}`,
    version: 1,
    state: Charging,
    outcome: Schema.Union([Paid, Unpaid]),
    ports: [Charge, Deadline],
    start: Machine.next({
      state: Charging.make({ order }),
      commands: [Charge.make({ order }), Deadline.make({ at: startedAt + 60_000 })],
    }),
    decide: (_state, fact) =>
      Match.value(fact).pipe(
        Match.tag('Charged', ({ receipt }) => Machine.done(Paid.make({ receipt }))),
        Match.tag('Declined', () => Machine.done(Unpaid.make({ reason: 'declined' }))),
        Match.tag('Deadline', () => Machine.done(Unpaid.make({ reason: 'late' }))),
        Match.exhaustive,
      ),
  })
