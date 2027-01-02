import { Domain, Store } from '@systemfsoftware/effect-machine'
import * as Duration from 'effect/Duration'
import { describe, expect, it } from 'tstyche'

import {
  company,
  invoice,
  type joined,
  kiosk,
  type mail,
  Pack,
  pack,
  Pay,
  payOrPack,
  Refund,
  Remind,
  sales,
  shop,
  type WasPacked,
  type WasPaid,
  type WasRefunded,
  type WasReminded,
} from './samples/Shop.fixture.js'

type PublishedBy<D extends { readonly events: ReadonlyArray<{ readonly Type: object }> }> = D['events'][number]['Type']

const rest = { WasPacked: Domain.publish, WasRefunded: Domain.publish }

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
    const command = Pay.make({ cents: 1 })
    shop.when(({ send }) => {
      const own = send({ command, refused: { AlreadyPaid: () => [] } })
      expect(shop.when).type.toBeCallableWith(() => ({ ...rest, WasPaid: () => [own] }))
      return { ...rest, WasPaid: Domain.publish }
    })
    kiosk.when(({ send }) => {
      const foreign = send({ command })
      expect(shop.when).type.not.toBeCallableWith(() => ({ ...rest, WasPaid: () => [foreign] }))
      return { WasPaid: Domain.publish }
    })
  })

  it('Should_Refuse_When_ReactionWasNotMadeBySend', () => {
    const byHand = { command: Pay.make({ cents: 1 }), after: Duration.zero, refused: () => [] }
    expect(shop.when).type.not.toBeCallableWith(() => ({ ...rest, WasPaid: () => [byHand] }))
  })

  it('Should_Refuse_When_OneOfTwoTablesAnswersAPrivateEvent', () => {
    const known = { ...rest, WasReminded: Domain.publish }
    const eitherTable = [known, { ...known, WasPaid: Domain.publish }][0] ?? known
    expect(company.when(() => eitherTable)).type.toRaiseError('WasPaid is not an event of this domain')
  })

  it('Should_CountAnEventAsPublished_When_ItsEntryMayPublishIt', () => {
    const entry = [Domain.publish, () => []][0] ?? Domain.publish
    const maybe = shop.when(() => ({ ...rest, WasPaid: entry }))
    expect<PublishedBy<typeof maybe>>().type.toBe<WasPaid | WasPacked | WasRefunded>()
  })

  it('Should_ShowOnlyPublishedEvents_When_DomainIsFinished', () => {
    expect<PublishedBy<typeof sales>>().type.toBe<WasPacked | WasRefunded>()
    expect<PublishedBy<typeof mail>>().type.toBe<WasReminded>()
    expect<PublishedBy<typeof joined>>().type.toBe<WasReminded>()
  })

  it('Should_TakeEveryEventInside_When_ReactionsAreAsked', () => {
    expect<Parameters<typeof joined.reactionsTo>[0]['event']>().type.toBe<
      WasPaid | WasPacked | WasRefunded | WasReminded
    >()
  })

  it('Should_Refuse_When_OuterDomainAnswersAPrivateEvent', () => {
    expect(company.when(() => ({ ...rest, WasReminded: Domain.publish, WasPaid: Domain.publish }))).type.toRaiseError(
      'WasPaid is not an event of this domain',
    )
  })

  it('Should_Refuse_When_DomainHasNoPart', () => {
    expect(Domain.make).type.toBeCallableWith({ name: 'One', asks: [Pack], parts: [pack] })
    expect(Domain.make).type.toBeCallableWith({ name: 'Nested', asks: [Pay], parts: [sales] })
    expect(Domain.make).type.not.toBeCallableWith({ name: 'None', asks: [Pay], parts: [] })
  })

  it('Should_Refuse_When_WhatMayBeAskedIsNotACommandOfAPart', () => {
    expect(Domain.make).type.not.toBeCallableWith({ name: 'One', asks: [], parts: [pack] })
    expect(Domain.make).type.not.toBeCallableWith({ name: 'One', asks: [Remind], parts: [pack] })
  })

  it('Should_Refuse_When_ACommandIsSentByNobody', () => {
    const counter = Domain.make({ name: 'Counter', asks: [Pay], parts: [invoice, pack] })
    expect(counter.when(() => ({ ...rest, WasPaid: Domain.publish }))).type.toRaiseError(
      'Pack is sent by nobody; send it, or add it to asks',
    )
    expect(counter.when(({ send }) => ({
      ...rest,
      WasPaid: ({ cents }) => [send({ command: Pack.make({ cents }), refused: { TooHeavy: () => [] } })],
    }))).type.toRaiseError('Refund is sent by nobody; send it, or add it to asks')
  })

  it('Should_TakeACommandAsSent_When_OnlyAnAnswerToARefusalSendsIt', () => {
    const counter = Domain.make({ name: 'Counter', asks: [Pay], parts: [invoice, pack] })
    counter.when(({ send }) => ({
      ...rest,
      WasPaid: ({ cents }) => [
        send({
          command: Pack.make({ cents }),
          refused: { TooHeavy: () => [send({ command: Refund.make({}), refused: { NotPaid: () => [] } })] },
        }),
      ],
    }))
  })

  it('Should_TakeOnlyWhatMayBeAsked_When_CommandComesFromOutside', () => {
    const counter = Domain.make({ name: 'Counter', asks: [Pay], parts: [invoice, pack] }).when(({ send }) => ({
      ...rest,
      WasPaid: ({ cents }) => [
        send({
          command: Pack.make({ cents }),
          refused: { TooHeavy: () => [send({ command: Refund.make({}), refused: { NotPaid: () => [] } })] },
        }),
      ],
    }))
    expect(Store.handle(counter)).type.toBeCallableWith({ id: 'one', command: Pay.make({ cents: 1 }) })
    expect(Store.handle(counter)).type.not.toBeCallableWith({ id: 'one', command: Refund.make({}) })
  })
})
