import { Check } from '@systemfsoftware/effect-machine'
import type { Domain } from '@systemfsoftware/effect-machine'
import * as Arbitrary from 'effect/Arbitrary'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as Equal from 'effect/Equal'
import type * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Predicate from 'effect/Predicate'
import type * as Schema from 'effect/Schema'
import type { Store } from '../../settings.ts'
import { RUNS } from '../../settings.ts'
import * as Bank from '../bank.schema.ts'
import { account, bank, customer, Payments, Returned, transfer, username } from '../bank.ts'

const draw = <S extends Schema.Constraint>(schema: S) => Arbitrary.sampleEffect(Arbitrary.schema(schema), { count: 50 })

const payments = Payments.of({
  refund: ({ settlementId }) => Effect.succeed({ refundId: `refund of ${settlementId}` }),
})

type Inside = typeof bank extends Domain.Domain<infer _Asked, infer _Said, infer _No, infer All, infer _E, infer _R>
  ? All
  : never
type Command = Inside['command']
type Event = Inside['event']
type Named<Value extends { readonly _tag: string }, Tag extends string> = Extract<Value, { readonly _tag: Tag }>
type Steps = ReadonlyArray<Pick<Check.Step<Command, Event, object>, 'command' | 'events' | 'now'>>

const sum = (amounts: ReadonlyArray<number>) => amounts.reduce((total, amount) => total + amount, 0)

const tagged = <const Tag extends string>(tag: Tag) =>
<Value extends { readonly _tag: string }>(
  value: Value,
): value is Extract<Value, { readonly _tag: Tag }> => Predicate.isTagged(value, tag)

const isOpen = tagged('Open')
const mayUse = (open: typeof Bank.Open.Type, by: Bank.Actor) =>
  !tagged('Customer')(by) || open.customerId === by.customerId

const accepted = <const Tag extends Command['_tag']>(steps: Steps, tag: Tag): ReadonlyArray<Named<Command, Tag>> =>
  steps.flatMap(({ command, events }) => tagged(tag)(command) && events.length > 0 ? [command] : [])
const said = <const Tag extends Event['_tag']>(steps: Steps, tag: Tag): ReadonlyArray<Named<Event, Tag>> =>
  steps.flatMap(({ events }) => events).filter(tagged(tag))

const dayOf = DateTime.formatIsoDateUtc
const withdrawnOn = ({ accountId, now, steps }: {
  readonly accountId: string
  readonly now: DateTime.Utc
  readonly steps: Steps
}) =>
  sum(
    said(
      steps.filter(({ command, now: then }) =>
        tagged('WithdrawMoney')(command) && command.accountId === accountId && dayOf(then) === dayOf(now)
      ),
      'MoneyWithdrawn',
    ).map(({ amount }) => amount),
  )

interface Deciding {
  readonly command: Command
  readonly before: Check.Records
  readonly now: DateTime.Utc
  readonly earlier: Steps
}

const firstOf = (reasons: Readonly<Record<string, boolean>>) => Object.keys(reasons).find((reason) => reasons[reason])

const reasonToRefuse = ({ before, command, earlier, now }: Deciding): string | undefined => {
  const at = (accountId: string) => before.get(account, accountId)
  const using = ({ accountId, by }: { readonly accountId: string; readonly by: Bank.Actor }) => {
    const state = at(accountId)
    return { NotOpen: !isOpen(state), NotOwner: isOpen(state) && !mayUse(state, by) }
  }
  const paying = ({ accountId, amount }: { readonly accountId: string; readonly amount: number }) => {
    const state = at(accountId)
    return {
      Frozen: isOpen(state) && state.frozen !== null,
      InsufficientFunds: isOpen(state) && amount > state.balance,
    }
  }
  const never = () => undefined
  return Match.valueTags(command, {
    OpenAccount: ({ accountId }) => firstOf({ AlreadyOpen: !tagged('Unopened')(at(accountId)) }),
    ChangeOwner: ({ accountId, by }) =>
      firstOf({ NotOpen: !isOpen(at(accountId)), NotPermitted: !tagged('Agent')(by) }),
    DepositMoney: (asked) => firstOf(using(asked)),
    WithdrawMoney: (asked) =>
      firstOf({
        ...using(asked),
        ...paying(asked),
        DailyLimitExceeded:
          withdrawnOn({ accountId: asked.accountId, now, steps: earlier }) + asked.amount > Bank.DAILY_LIMIT,
      }),
    FreezeAccount: (asked) => firstOf(using(asked)),
    CloseAccount: (asked) => {
      const state = at(asked.accountId)
      return firstOf({ ...using(asked), BalanceNotZero: isOpen(state) && state.balance !== 0 })
    },
    DebitTransfer: (asked) =>
      firstOf({ ...using({ accountId: asked.accountId, by: asked.requestedBy }), ...paying(asked) }),
    CreditTransfer: ({ accountId }) => firstOf({ NotOpen: !isOpen(at(accountId)) }),
    RefundTransfer: never,
    RecordSettlement: never,
    RequestTransfer: ({ from, to, transferId }) =>
      firstOf({ AlreadyRequested: !tagged('New')(before.get(transfer, transferId)), SameAccount: from === to }),
    ApproveTransfer: ({ by, transferId }) =>
      firstOf({
        NotPermitted: !tagged('Agent')(by),
        NotAwaitingApproval: !tagged('AwaitingApproval')(before.get(transfer, transferId)),
      }),
    ExpireTransfer: never,
    CompleteTransfer: never,
    FailTransfer: never,
    RegisterCustomer: ({ by, customerId, username: wanted }) =>
      firstOf({
        NotTheCustomer: tagged('Customer')(by) && by.customerId !== customerId,
        AlreadyRegistered: tagged('Registered')(before.get(customer, customerId)),
        UsernameTaken: tagged('Claimed')(before.get(username, wanted)),
      }),
    EnterCustomer: never,
    ClaimUsername: never,
    ReturnSettlement: never,
  })
}

const mayDoNothing = ({ before, command }: Pick<Deciding, 'before' | 'command'>) => {
  if (tagged('FreezeAccount')(command)) {
    const state = before.get(account, command.accountId)
    return isOpen(state) && state.frozen !== null
  }
  if (tagged('ExpireTransfer')(command)) {
    return !tagged('AwaitingApproval')(before.get(transfer, command.transferId))
  }
  return (tagged('CompleteTransfer')(command) || tagged('FailTransfer')(command)) &&
    !tagged('Pending')(before.get(transfer, command.transferId))
}

const moved = ({ steps, transferId }: { readonly steps: Steps; readonly transferId: string }) => {
  const of = (each: { readonly transferId: string }) => each.transferId === transferId
  const amounts = (events: ReadonlyArray<{ readonly transferId: string; readonly amount: number }>) =>
    events.filter(of).map(({ amount }) => amount)
  return {
    asked: accepted(steps, 'RequestTransfer').find(of),
    debits: amounts(said(steps, 'TransferDebited')),
    credits: amounts(said(steps, 'TransferCredited')),
    back: amounts([...said(steps, 'TransferRefunded'), ...said(steps, 'RefundStranded')]),
  }
}

const paid = (settlements: ReadonlyArray<{ readonly settlementId: string; readonly amount: number }>) =>
  settlements.map(({ amount, settlementId }) => `${amount} for ${settlementId}`).sort().join('\n')

export const check = (store?: Layer.Layer<Store>) =>
  Check.run({
    domain: bank,
    draw,
    runs: RUNS,
    ...store === undefined ? {} : { store },
    always: {
      'never-overdrawn': ({ after }) => after.all(account).every(({ state }) => !isOpen(state) || state.balance >= 0),
      'daily-limit': ({ command, now, steps }) =>
        !tagged('WithdrawMoney')(command) ||
        withdrawnOn({ accountId: command.accountId, now, steps }) <= Bank.DAILY_LIMIT,
      'closed-stays-closed': ({ after, before }) =>
        before.all(account).every(({ key, state }) =>
          !tagged('Closed')(state) || tagged('Closed')(after.get(account, key))
        ),
      'money-leaves-by-two-doors': ({ after, before, events }) =>
        before.all(account).every(({ key, state }) => {
          const now = after.get(account, key)
          return !isOpen(state) || !isOpen(now) || now.balance >= state.balance ||
            events.some((event) => tagged('MoneyWithdrawn')(event) || tagged('TransferDebited')(event))
        }),
      'agents-change-owners': ({ after, before, command }) =>
        before.all(account).every(({ key, state }) => {
          const now = after.get(account, key)
          return !isOpen(state) || !isOpen(now) || now.customerId === state.customerId ||
            (tagged('ChangeOwner')(command) && tagged('Agent')(command.by) && now.customerId === command.customerId)
        }),
      'own-account-only': ({ before, command, events }) => {
        if (events.length === 0 || !('accountId' in command)) return true
        const by = 'requestedBy' in command ? command.requestedBy : 'by' in command ? command.by : undefined
        const open = before.get(account, command.accountId)
        return by === undefined || tagged('ChangeOwner')(command) || (isOpen(open) && mayUse(open, by))
      },
      'frozen-pays-nothing': ({ after, before }) =>
        before.all(account).every(({ key, state }) => {
          const now = after.get(account, key)
          return !isOpen(state) || state.frozen === null || !isOpen(now) ||
            (now.balance >= state.balance && now.frozen === state.frozen)
        }),
      'closing-loses-nothing': ({ after, before }) =>
        before.all(account).every(({ key, state }) =>
          !isOpen(state) || isOpen(after.get(account, key)) || state.balance === 0
        ),
      'opens-empty': ({ after, before, command }) =>
        after.all(account).every(({ key, state }) =>
          !isOpen(state) || !tagged('Unopened')(before.get(account, key)) ||
          (tagged('OpenAccount')(command) && state.customerId === command.customerId &&
            state.owner === command.owner && state.balance === 0 && state.frozen === null)
        ),
      'event-tells-the-truth': ({ after, before, command, events }) =>
        events.every((event) => {
          if (!('amount' in event) || !('amount' in command)) return true
          if (event.amount !== command.amount) return false
          if (!('balance' in event) || !('accountId' in command)) return true
          const was = before.get(account, command.accountId)
          const now = after.get(account, command.accountId)
          const falls = tagged('MoneyWithdrawn')(event) || tagged('TransferDebited')(event)
          return isOpen(was) && isOpen(now) && now.balance === event.balance &&
            now.balance === was.balance + (falls ? -event.amount : event.amount)
        }),
      'refused-when-said': ({ before, command, now, refusal, steps }) =>
        refusal?._tag === reasonToRefuse({ before, command, earlier: steps.slice(0, -1), now }),
      'nothing-is-ignored': ({ before, command, events, refusal }) =>
        refusal !== undefined || events.length > 0 || mayDoNothing({ before, command }),
      'large-needs-approval': ({ command, events, steps }) =>
        !tagged('DebitTransfer')(command) || events.length === 0 || command.amount < Bank.APPROVAL_FROM ||
        accepted(steps, 'ApproveTransfer').some(({ by, transferId }) =>
          transferId === command.transferId && tagged('Agent')(by)
        ),
      'money-goes-where-asked': ({ command, events, steps }) => {
        const debits = tagged('DebitTransfer')(command)
        const credits = tagged('CreditTransfer')(command)
        if (events.length === 0 || !(debits || credits || tagged('RefundTransfer')(command))) return true
        const { asked, back, credits: credited, debits: debited } = moved({ steps, transferId: command.transferId })
        return asked !== undefined && command.accountId === (credits ? asked.to : asked.from) &&
          command.amount === asked.amount && (!debits || Equal.equals(command.requestedBy, asked.by)) &&
          debited.length === 1 && credited.length + back.length <= 1
      },
      'approval-lasts-a-day': ({ events, now, sends }) =>
        !events.some(tagged('ApprovalNeeded')) ||
        sends.some(({ command, due }) =>
          tagged('ExpireTransfer')(command) && DateTime.Equivalence(due, DateTime.add(now, { hours: 24 }))
        ),
      'ended-stays-ended': ({ after, before }) =>
        before.all(transfer).every(({ key, state }) => {
          const now = after.get(transfer, key)
          return (!tagged('Completed')(state) || tagged('Completed')(now)) &&
            (!tagged('Failed')(state) || tagged('Failed')(now))
        }),
      'registered-in-their-name': ({ command, events, sends }) =>
        !tagged('RegisterCustomer')(command) || events.length === 0 ||
        sends.some(({ command: next }) =>
          tagged('OpenAccount')(next) && next.accountId === `${command.customerId} main` &&
          next.customerId === command.customerId && next.owner === command.name
        ),
      'refund-is-recorded': ({ command, events, heard }) =>
        !tagged('ReturnSettlement')(command) ||
        events.some((event) =>
          tagged('SettlementReturned')(event) && event.settlementId === command.settlementId &&
          event.refundId === heard(Returned)?.refundId
        ),
      'customers-register-themselves': ({ command, events }) =>
        !tagged('RegisterCustomer')(command) || events.length === 0 || tagged('Agent')(command.by) ||
        command.by.customerId === command.customerId,
      'name-held-by-its-customer': ({ after, before }) =>
        before.all(username).every(({ key, state }) => {
          const now = after.get(username, key)
          return !tagged('Claimed')(state) || (tagged('Claimed')(now) && now.customerId === state.customerId)
        }) &&
        after.all(username).every(({ key, state }) => {
          const held = tagged('Claimed')(state) ? after.get(customer, state.customerId) : undefined
          return held === undefined || (tagged('Registered')(held) && held.username === key)
        }) &&
        after.all(customer).every(({ key, state }) => {
          const claim = tagged('Registered')(state) ? after.get(username, state.username) : undefined
          return claim === undefined || (tagged('Claimed')(claim) && claim.customerId === key)
        }),
    },
    atRest: {
      'no-money-lost': ({ steps }) =>
        said(steps, 'TransferDebited').every(({ amount, transferId }) => {
          const { back, credits } = moved({ steps, transferId })
          return sum([...credits, ...back]) === amount
        }),
      'outcome-tells-the-truth': ({ records, steps }) =>
        records.all(transfer).every(({ key, state }) =>
          tagged('Completed')(state) === moved({ steps, transferId: key }).credits.length > 0
        ),
      'every-transfer-ends': ({ records }) =>
        records.all(transfer).every(({ state }) => tagged('Completed')(state) || tagged('Failed')(state)),
      'registered-has-account': ({ records }) =>
        records.all(customer).every(({ key, state }) =>
          !tagged('Registered')(state) || !tagged('Unopened')(records.get(account, `${key} main`))
        ),
      'settlement-returned': ({ steps }) =>
        paid(said(steps, 'SettlementOnClosedAccount')) === paid(said(steps, 'SettlementReturned')),
    },
  }).pipe(Effect.provideService(Payments, payments))
