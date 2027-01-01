import { Lifecycle } from '@systemfsoftware/effect-machine'
import type { Result } from 'effect/Result'
import { describe, expect, it } from 'tstyche'

import {
  account,
  accounts,
  closed,
  closedWithoutClose,
  Deposit,
  deposited,
  NotOpen,
  Open,
  open,
  Opened,
  openNeverRefusesClose,
  Undeclared,
  Unopened,
  unopened,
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
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: openNeverRefusesClose, Closed: closed })
  })

  it('Should_Refuse_When_DeclaredEventNeverHappens', () => {
    const silent = { ...open, Deposit: () => Lifecycle.stay() }
    expect(cells).type.not.toBeCallableWith({ Unopened: unopened, Open: silent, Closed: closed })
  })

  it('Should_Refuse_When_MoveLeavesOutTheDataOfItsState', () => {
    expect(Open.enter).type.toBeCallableWith({ balance: 0 }, [Opened.make({})])
    expect(Open.enter).type.not.toBeCallableWith({}, [Opened.make({})])
  })

  it('Should_Refuse_When_FirstStateAlreadyHoldsData', () => {
    const shape = {
      name: 'Account',
      states: [Unopened, Open],
      commands: [Deposit],
      events: [Opened],
      errors: [NotOpen],
    } as const
    expect(Lifecycle.make).type.toBeCallableWith({ ...shape, initial: Unopened })
    expect(Lifecycle.make).type.not.toBeCallableWith({ ...shape, initial: Open })
  })

  it('Should_Refuse_When_StateIsWrittenByHand', () => {
    expect(accounts.decide).type.toBeCallableWith(accounts.initial, Deposit.make({ amount: 1 }))
    expect(accounts.decide).type.not.toBeCallableWith({ _tag: 'Open', balance: 5 }, Deposit.make({ amount: 1 }))
  })

  it('Should_NameOnlyItsOwnRefusals_When_CommandIsDecided', () => {
    expect<FailureOf<typeof deposited>>().type.toBe<NotOpen | Lifecycle.IllegalState>()
  })
})
