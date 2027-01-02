import { Lifecycle } from '@systemfsoftware/effect-machine'
import type { Result } from 'effect/Result'
import * as Schema from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

import {
  account,
  accounts,
  BalanceNotZero,
  Closed,
  closed,
  closedWithoutClose,
  Deposit,
  Deposited,
  deposited,
  moment,
  NeverDeclared,
  NotOpen,
  Open,
  open,
  Opened,
  openNeverRecordsDeposit,
  openNeverRefusesClose,
  type Stay,
  told,
  Undeclared,
  Unopened,
  unopened,
  WasClosed,
} from './samples/Account.fixture.js'

const { cells } = account

type FailureOf<Answer> = Answer extends Result<object, infer Failure> ? Failure : never

describe('Lifecycle', () => {
  it('Should_Accept_When_EveryStateAnswersEveryCommand', () => {
    expect(cells).type.toBeCallableWith({ Unopened: unopened, Open: open, Closed: closed })
  })

  it('Should_Refuse_When_StateHasNoCells', () => {
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: open })
  })

  it('Should_Refuse_When_CommandIsUndecidedInOneState', () => {
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: closedWithoutClose })
  })

  it('Should_Refuse_When_CellReadsDataItsStateDoesNotHold', () => {
    const readsOpen = { ...closed, Close: open.Close }
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: readsOpen })
  })

  it('Should_Refuse_When_CellAnswersWithAnUndeclaredError', () => {
    const undeclared = { ...closed, Close: () => Undeclared.make({}) }
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: undeclared })
  })

  it('Should_Refuse_When_DeclaredErrorIsNeverReturned', () => {
    expect(cells({ Unopened: unopened, Open: openNeverRefusesClose, Closed: closed })).type.toRaiseError(
      'no cell answers Close with the error BalanceNotZero; return it or remove it',
    )
  })

  it('Should_Refuse_When_CommandForgetsARefusalAnotherCommandStillGives', () => {
    const deposits = { Deposit: () => Lifecycle.stay() }
    expect(
      cells({ Unopened: { ...unopened, ...deposits }, Open: open, Closed: { ...closed, ...deposits } }),
    ).type.toRaiseError('no cell answers Deposit with the error NotOpen; return it or remove it')
  })

  it('Should_Refuse_When_CellMovesWhereItsStateMayNotGo', () => {
    const reopened = { ...closed, OpenAccount: unopened.OpenAccount }
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: reopened })
  })

  it('Should_Refuse_When_CellMakesTheMoveOfAnotherCommand', () => {
    const closedByDeposit = { ...open, Deposit: () => Closed.enter({}, [Deposited.make({ amount: 1 })]) }
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: closedByDeposit, Closed: closed })
  })

  it('Should_Refuse_When_DeclaredMoveIsNeverMade', () => {
    const staysOpen = {
      ...open,
      Close: ({ balance }: Lifecycle.Of<typeof Open>) =>
        balance === 0 ? Lifecycle.stay(WasClosed.make({})) : BalanceNotZero.make({ balance }),
    }
    expect(cells({ Unopened: unopened, Open: staysOpen, Closed: closed })).type.toRaiseError(
      'Close never moves Open to Closed; make that move or remove it',
    )
  })

  it('Should_Refuse_When_MovesAreMissingOrNameNoStateOrCommand', () => {
    const shape = {
      name: 'Account',
      states: [Unopened, Open],
      initial: Unopened,
      key: () => 'only',
      commands: [Deposit],
      events: [Opened],
      errors: {},
    } as const
    const firstDeposit = { Deposit: [Open] } as const
    expect(Lifecycle.make).type.toBeCallableWith({ ...shape, moves: { Unopened: firstDeposit, Open: {} } })
    expect(Lifecycle.make).type.not.toBeCallableWith({ ...shape, moves: { Unopened: firstDeposit } })
    expect(Lifecycle.make).type.not.toBeCallableWith({
      ...shape,
      moves: { Unopened: firstDeposit, Open: {}, Shut: {} },
    })
    expect(Lifecycle.make).type.not.toBeCallableWith({ ...shape, moves: { Unopened: { Deposit: [Closed] }, Open: {} } })
    expect(Lifecycle.make).type.not.toBeCallableWith({ ...shape, moves: { Unopened: { Pay: [Open] }, Open: {} } })
  })

  it('Should_Accept_When_GuardGivesTheErrorNoCellGives', () => {
    const rows = { Unopened: unopened, Open: openNeverRefusesClose, Closed: closed }
    const guarded = account.guards({ Close: () => BalanceNotZero.make({ balance: 1 }) })
    expect(guarded.cells).type.toBeCallableWith(rows)
  })

  it('Should_Refuse_When_GuardMayNotGiveTheErrorNoCellGives', () => {
    const rows = { Unopened: unopened, Open: openNeverRefusesClose, Closed: closed }
    const perhaps: { readonly Close?: () => BalanceNotZero } = {}
    expect(account.guards({ Close: () => undefined }).cells(rows)).type.toRaiseError(
      'no cell answers Close with the error BalanceNotZero; return it or remove it',
    )
    expect(account.guards(perhaps).cells(rows)).type.toRaiseError(
      'no cell answers Close with the error BalanceNotZero; return it or remove it',
    )
  })

  it('Should_Refuse_When_GuardIsForNoCommandOrGivesAnotherCommandsError', () => {
    expect(account.guards).type.not.toBeCallableWith({ Withdraw: () => undefined })
    expect(account.guards).type.not.toBeCallableWith({ Deposit: () => BalanceNotZero.make({ balance: 1 }) })
  })

  it('Should_Refuse_When_CellAnswersWithTheErrorOfAnotherCommand', () => {
    const borrowed = { ...closed, Deposit: closed.OpenAccount }
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: borrowed })
  })

  it('Should_Refuse_When_DeclaredEventNeverHappens', () => {
    expect(cells({ Unopened: unopened, Open: openNeverRecordsDeposit, Closed: closed })).type.toRaiseError(
      'no cell answers with the event Deposited; return it or remove it',
    )
  })

  it('Should_Refuse_When_CellRecordsAnUndeclaredEvent', () => {
    const undeclared = { ...closed, Close: () => Lifecycle.stay(NeverDeclared.make({})) }
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: undeclared })
  })

  it('Should_Refuse_When_StateHasNoSingleLiteralTag', () => {
    expect(Lifecycle.state).type.toBeCallableWith(Schema.TaggedStruct('Open', {}))
    expect(Lifecycle.state).type.not.toBeCallableWith(Schema.Struct({ _tag: Schema.String }))
    expect(Lifecycle.state).type.not.toBeCallableWith(Schema.Struct({ _tag: Schema.Literals(['Open', 'Reopened']) }))
  })

  it('Should_KeepTheRefusal_When_ErrorIsNamedLikeAChange', () => {
    expect<FailureOf<typeof told>>().type.toBe<Stay | Lifecycle.IllegalState>()
  })

  it('Should_Refuse_When_MoveLeavesOutTheDataOfItsState', () => {
    expect(Open.enter).type.toBeCallableWith({ balance: 0 }, [Opened.make({})])
    expect(Open.enter).type.not.toBeCallableWith({}, [Opened.make({})])
  })

  it('Should_Refuse_When_FirstStateAlreadyHoldsData', () => {
    const shape = {
      name: 'Account',
      states: [Unopened, Open],
      moves: { Unopened: { Deposit: [Open] }, Open: {} },
      key: () => 'only',
      commands: [Deposit],
      events: [Opened],
      errors: { Deposit: [NotOpen] },
    } as const
    expect(Lifecycle.make).type.toBeCallableWith({ ...shape, initial: Unopened })
    expect(Lifecycle.make).type.not.toBeCallableWith({ ...shape, initial: Open })
    expect(Lifecycle.make).type.not.toBeCallableWith({ ...shape, initial: Unopened, errors: { Withdraw: [NotOpen] } })
  })

  it('Should_Refuse_When_StateIsWrittenByHand', () => {
    expect(accounts.decide).type.toBeCallableWith(accounts.initial, Deposit.make({ amount: 1 }), moment)
    expect(accounts.decide).type.not.toBeCallableWith({ _tag: 'Open', balance: 5 }, Deposit.make({ amount: 1 }), moment)
  })

  it('Should_NameOnlyItsOwnRefusals_When_CommandIsDecided', () => {
    expect<FailureOf<typeof deposited>>().type.toBe<NotOpen | Lifecycle.IllegalState>()
  })
})
