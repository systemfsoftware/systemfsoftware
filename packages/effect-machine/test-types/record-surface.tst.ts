import { Machine } from '@systemfsoftware/effect-machine'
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

const Elsewhere = Machine.state(Schema.TaggedStruct('Elsewhere', {}))
const { answers } = account

type FailureOf<Answer> = Answer extends Result<object, infer Failure> ? Failure : never

describe('Machine.record', () => {
  it('Should_Accept_When_EveryStateAnswersEveryCommand', () => {
    expect(answers).type.toBeCallableWith({ Unopened: unopened, Open: open, Closed: closed })
  })

  it('Should_Refuse_When_StateHasNoAnswers', () => {
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: open })
  })

  it('Should_Refuse_When_CommandIsUndecidedInOneState', () => {
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: closedWithoutClose })
  })

  it('Should_Refuse_When_StateReadsDataItsStateDoesNotHold', () => {
    const readsOpen = { ...closed, Close: open.Close }
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: readsOpen })
  })

  it('Should_Refuse_When_StateAnswersWithAnUndeclaredError', () => {
    const undeclared = { ...closed, Close: () => Undeclared.make({}) }
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: undeclared })
  })

  it('Should_Refuse_When_DeclaredErrorIsNeverReturned', () => {
    expect(answers({ Unopened: unopened, Open: openNeverRefusesClose, Closed: closed })).type.toRaiseError(
      'no state answers Close with the error BalanceNotZero; return it or remove it',
    )
  })

  it('Should_Refuse_When_CommandForgetsARefusalAnotherCommandStillGives', () => {
    const deposits = { Deposit: () => Machine.stay() }
    expect(
      answers({ Unopened: { ...unopened, ...deposits }, Open: open, Closed: { ...closed, ...deposits } }),
    ).type.toRaiseError('no state answers Deposit with the error NotOpen; return it or remove it')
  })

  it('Should_Refuse_When_AnswerMovesWithoutNamingTheState', () => {
    const unnamed = { ...open, Close: () => Closed.enter({}, [WasClosed.make({})]) }
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: unnamed, Closed: closed })
  })

  it('Should_Refuse_When_AnswerEntersAStateItDoesNotName', () => {
    expect(Machine.to(Closed)).type.toBeCallableWith(() => Closed.enter({}, []))
    expect(Machine.to(Open)).type.not.toBeCallableWith(() => Closed.enter({}, []))
  })

  it('Should_Refuse_When_NamedStateIsNeverEntered', () => {
    const staysOpen = {
      ...open,
      Close: Machine.to(Closed)(({ balance }: Machine.Of<typeof Open>) =>
        balance === 0 ? Machine.stay(WasClosed.make({})) : BalanceNotZero.make({ balance })
      ),
    }
    expect(answers({ Unopened: unopened, Open: staysOpen, Closed: closed })).type.toRaiseError(
      'Close never moves Open to Closed; make that move or remove it',
    )
  })

  it('Should_Refuse_When_NamedStateIsNotAStateOfTheRecord', () => {
    const lost = { ...closed, OpenAccount: Machine.to(Elsewhere)(() => Elsewhere.enter({}, [])) }
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: lost })
  })

  it('Should_Refuse_When_StateAnswersWithTheErrorOfAnotherCommand', () => {
    const borrowed = { ...closed, Deposit: closed.OpenAccount }
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: borrowed })
  })

  it('Should_Refuse_When_DeclaredEventNeverHappens', () => {
    expect(answers({ Unopened: unopened, Open: openNeverRecordsDeposit, Closed: closed })).type.toRaiseError(
      'no state answers with the event Deposited; return it or remove it',
    )
  })

  it('Should_Refuse_When_StateRecordsAnUndeclaredEvent', () => {
    const undeclared = { ...closed, Close: () => Machine.stay(NeverDeclared.make({})) }
    expect(answers).type.not.toBeCallableWith({ Unopened: unopened, Open: open, Closed: undeclared })
  })

  it('Should_Refuse_When_StateHasNoSingleLiteralTag', () => {
    expect(Machine.state).type.toBeCallableWith(Schema.TaggedStruct('Open', {}))
    expect(Machine.state).type.not.toBeCallableWith(Schema.Struct({ _tag: Schema.String }))
    expect(Machine.state).type.not.toBeCallableWith(Schema.Struct({ _tag: Schema.Literals(['Open', 'Reopened']) }))
  })

  it('Should_Refuse_When_XStateWouldReadTheNameOfAStateAsAPath', () => {
    expect(Machine.state).type.toBeCallableWith(Schema.TaggedStruct('bank/Open', {}))
    expect(Machine.state).type.not.toBeCallableWith(Schema.TaggedStruct('bank.Open', {}))
    expect(Machine.state).type.not.toBeCallableWith(Schema.TaggedStruct('#Open', {}))
    expect(Machine.state).type.not.toBeCallableWith(Schema.TaggedStruct('', {}))
  })

  it('Should_KeepTheRefusal_When_ErrorIsNamedLikeAChange', () => {
    expect<FailureOf<typeof told>>().type.toBe<Stay | Machine.IllegalState>()
  })

  it('Should_Refuse_When_MoveLeavesOutTheDataOfItsState', () => {
    expect(Open.enter).type.toBeCallableWith({ balance: 0 }, [Opened.make({})])
    expect(Open.enter).type.not.toBeCallableWith({}, [Opened.make({})])
  })

  it('Should_Refuse_When_FirstStateAlreadyHoldsData', () => {
    const shape = {
      name: 'Account',
      states: [Unopened, Open],
      key: () => 'only',
      commands: [Deposit],
      events: [Opened],
      errors: { Deposit: [NotOpen] },
    } as const
    expect(Machine.record).type.toBeCallableWith({ ...shape, initial: Unopened })
    expect(Machine.record).type.not.toBeCallableWith({ ...shape, initial: Open })
    expect(Machine.record).type.not.toBeCallableWith({ ...shape, initial: Unopened, errors: { Withdraw: [NotOpen] } })
  })

  it('Should_Refuse_When_StateIsWrittenByHand', () => {
    expect(accounts.decide).type.toBeCallableWith(accounts.initial, Deposit.make({ amount: 1 }), moment)
    expect(accounts.decide).type.not.toBeCallableWith({ _tag: 'Open', balance: 5 }, Deposit.make({ amount: 1 }), moment)
  })

  it('Should_NameOnlyItsOwnRefusals_When_CommandIsDecided', () => {
    expect<FailureOf<typeof deposited>>().type.toBe<NotOpen | Machine.IllegalState>()
  })
})
