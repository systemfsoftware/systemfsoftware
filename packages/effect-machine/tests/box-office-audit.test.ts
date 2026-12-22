import { describe, it } from '@systemfsoftware/vitest'
import { broken, type Coverage, type Records, seatsSoldTwice, verdict } from '../examples/box-office/audit.ts'

const paid: Records = {
  orders: [{ id: 'a', seat: 1 }],
  charges: [{ order: 'a', amount: 50 }],
  refunds: [],
  tickets: [{ order: 'a' }],
  cancellations: [],
  told: [{ order: 'a', outcome: 'Ticket' }],
  refused: [],
  died: [],
}

const refunded: Records = {
  ...paid,
  refunds: [{ order: 'a', amount: 50 }],
  tickets: [],
  told: [{ order: 'a', outcome: 'Expired' }],
}

const full: Coverage = {
  moments: [{ name: 'a kill', reached: true }],
  orders: 200,
  faults: [{ name: 'killed', orders: 20 }],
}

describe('The box office audit', () => {
  it.each(
    [
      ['a second charge', { ...paid, charges: [...paid.charges, ...paid.charges] }, 'paidOnce'],
      ['a ticket nobody paid for', { ...paid, charges: [] }, 'paidOnce'],
      ['a refund beside a ticket', { ...paid, refunds: refunded.refunds }, 'paidOnce'],
      ['money kept without a ticket', { ...refunded, refunds: [] }, 'moneyBack'],
      [
        'a refund larger than the charge',
        { ...refunded, refunds: [...refunded.refunds, ...refunded.refunds] },
        'moneyBack',
      ],
      ['a ticket after an accepted cancellation', { ...paid, cancellations: [{ order: 'a' }] }, 'cancelled'],
      ['a buyer told of a ticket that does not exist', { ...refunded, told: paid.told }, 'told'],
      ['a buyer with a ticket told it expired', { ...paid, told: refunded.told }, 'told'],
      [
        'a buyer told of a cancellation nobody made',
        { ...refunded, told: [{ order: 'a', outcome: 'Cancelled' }] },
        'told',
      ],
      ['a charged buyer told they were declined', { ...refunded, told: [{ order: 'a', outcome: 'Declined' }] }, 'told'],
      ['an order that never ends', { ...paid, told: [] }, 'ended'],
    ] satisfies ReadonlyArray<readonly [string, Records, string]>,
  )(
    'Should_AnswerBroken_When_ThereIs %s',
    function*([, records, rule], { expect }) {
      yield* expect(verdict({ records: [paid, records], coverage: full })).toMatchObject({
        answer: 'BROKEN',
        rules: [{ order: 'a', rule }],
      })
    },
  )

  it('Should_SayTheReadmeWarned_When_TheWorkerDiedAndTheCancellationWasLost', function*({ expect }) {
    const lost: Records = { ...paid, cancellations: [{ order: 'a' }] }
    yield* expect([broken(lost), broken({ ...lost, died: [{ order: 'a' }] })]).toEqual([
      [{ order: 'a', rule: 'cancelled', inReadme: false }],
      [{ order: 'a', rule: 'cancelled', inReadme: true }],
    ])
  })

  it('Should_AnswerHolds_When_EveryRuleHoldsAndEverythingWasTried', function*({ expect }) {
    yield* expect(verdict({ records: [paid, refunded], coverage: full })).toEqual({ answer: 'HOLDS' })
  })

  it('Should_AnswerNotTested_When_MomentOrFaultWasMissed', function*({ expect }) {
    const missed: Coverage = {
      moments: [{ name: 'a deploy during a charge', reached: false }],
      orders: 199,
      faults: [{ name: 'killed', orders: 19 }],
    }
    yield* expect([
      verdict({ records: [paid], coverage: missed }),
      verdict({ records: [{ ...paid, charges: [] }], coverage: missed }),
    ]).toMatchObject([
      {
        answer: 'NOT TESTED',
        missed: [
          'never reached: a deploy during a charge',
          'only 199 orders with random faults, and 200 are needed',
          'only 19 orders met "killed", and 20 are needed',
        ],
      },
      { answer: 'BROKEN' },
    ])
  })

  it('Should_ReportTheSeatOutsideTheVerdict_When_ItWasSoldTwice', function*({ expect }) {
    const twice: Records = {
      ...paid,
      orders: [...paid.orders, { id: 'b', seat: 1 }],
      charges: [...paid.charges, { order: 'b', amount: 50 }],
      tickets: [...paid.tickets, { order: 'b' }],
      told: [...paid.told, { order: 'b', outcome: 'Ticket' }],
    }
    yield* expect({ seats: seatsSoldTwice(twice), verdict: verdict({ records: [twice], coverage: full }) })
      .toEqual({ seats: [1], verdict: { answer: 'HOLDS' } })
  })
})
