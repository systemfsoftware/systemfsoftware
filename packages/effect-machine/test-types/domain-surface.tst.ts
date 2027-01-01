import { Domain } from '@systemfsoftware/effect-machine'
import { describe, expect, it } from 'tstyche'

import {
  company,
  joined,
  type mail,
  Pack,
  pack,
  packed,
  paid,
  Pay,
  payOrPack,
  Remind,
  sales,
  shop,
  type WasPacked,
  type WasPaid,
  type WasRefunded,
  type WasReminded,
} from './samples/Shop.fixture.js'

type PublishedBy<D extends { readonly events: ReadonlyArray<{ readonly Type: object }> }> = D['events'][number]['Type']

const rest = { WasPacked: Domain.publish, WasRefunded: Domain.publish } as const

describe('Domain', () => {
  it('Should_Refuse_When_EventIsNotAnswered', () => {
    expect(shop.when).type.toBeCallableWith(() => ({ ...rest, WasPaid: Domain.publish }))
    expect(shop.when).type.not.toBeCallableWith(() => rest)
  })

  it('Should_Refuse_When_AnswerNamesAnEventThatNeverHappens', () => {
    expect(shop.when(() => ({ ...rest, WasPaid: Domain.publish, WasLost: Domain.publish }))).type.toRaiseError(
      'WasLost is not an event of this domain',
    )
  })

  it('Should_Refuse_When_RefusalOfASentCommandIsNotAnswered', () => {
    shop.when(({ send }) => {
      const command = Pack.make({ cents: 1 })
      expect(send).type.toBeCallableWith({ command, refused: { TooHeavy: () => [] } })
      expect(send).type.not.toBeCallableWith({ command })
      expect(send).type.not.toBeCallableWith({ command, refused: {} })
      return { ...rest, WasPaid: Domain.publish }
    })
  })

  it('Should_AskOnlyForItsOwnRefusals_When_CommandIsSent', () => {
    shop.when(({ send }) => {
      const command = Pay.make({ cents: 1 })
      expect(send).type.toBeCallableWith({ command, refused: { AlreadyPaid: () => [] } })
      expect(send).type.not.toBeCallableWith({ command, refused: { AlreadyPaid: () => [], NotPaid: () => [] } })
      return { ...rest, WasPaid: Domain.publish }
    })
  })

  it('Should_Refuse_When_CommandBelongsToAnotherDomain', () => {
    shop.when(({ send }) => {
      expect(send).type.not.toBeCallableWith({ command: Remind.make({}) })
      return { ...rest, WasPaid: Domain.publish }
    })
    company.when(({ send }) => {
      expect(send).type.toBeCallableWith({ command: Remind.make({}) })
      return { ...rest, WasReminded: Domain.publish }
    })
  })

  it('Should_AskForEveryRefusal_When_CommandIsOneOfTwo', () => {
    shop.when(({ send }) => {
      const either = { command: payOrPack }
      expect(send).type.toBeCallableWith({ ...either, refused: { AlreadyPaid: () => [], TooHeavy: () => [] } })
      expect(send).type.not.toBeCallableWith(either)
      expect(send).type.not.toBeCallableWith({ ...either, refused: { AlreadyPaid: () => [] } })
      return { ...rest, WasPaid: Domain.publish }
    })
  })

  it('Should_Refuse_When_ReactionWasMadeInAnotherDomain', () => {
    const own = sales.reactionsTo(paid)
    const foreign = joined.reactionsTo(packed)
    expect(shop.when).type.toBeCallableWith(() => ({ ...rest, WasPaid: () => own }))
    expect(shop.when).type.not.toBeCallableWith(() => ({ ...rest, WasPaid: () => foreign }))
  })

  it('Should_ShowOnlyPublishedEvents_When_DomainIsFinished', () => {
    expect<PublishedBy<typeof sales>>().type.toBe<WasPacked | WasRefunded>()
    expect<PublishedBy<typeof mail>>().type.toBe<WasReminded>()
    expect<PublishedBy<typeof joined>>().type.toBe<WasReminded>()
  })

  it('Should_TakeEveryEventInside_When_ReactionsAreAsked', () => {
    expect<Parameters<typeof joined.reactionsTo>[0]>().type.toBe<WasPaid | WasPacked | WasRefunded | WasReminded>()
  })

  it('Should_Refuse_When_OuterDomainAnswersAPrivateEvent', () => {
    expect(company.when(() => ({ ...rest, WasReminded: Domain.publish, WasPaid: Domain.publish }))).type.toRaiseError(
      'WasPaid is not an event of this domain',
    )
  })

  it('Should_Refuse_When_DomainHasNoPart', () => {
    expect(Domain.make).type.toBeCallableWith({ name: 'One', parts: [pack] })
    expect(Domain.make).type.toBeCallableWith({ name: 'Nested', parts: [sales] })
    expect(Domain.make).type.not.toBeCallableWith({ name: 'None', parts: [] })
  })
})
