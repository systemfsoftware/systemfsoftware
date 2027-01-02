import { MemoryStore, Program } from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { describe, expect, it } from 'tstyche'

import { api, declared, everyDoor, program } from './samples/Program.fixture.js'
import { invoice, Pack, Pay, Refund, sales } from './samples/Shop.fixture.js'

class Ledger extends Context.Service<Ledger, { readonly charge: Effect.Effect<void> }>()(
  '@systemfsoftware/effect-machine/test-types/program-surface.tst/Ledger',
) {}

const poll: Effect.Effect<void> = Effect.suspend(() => Effect.andThen(Effect.sleep(1000), poll))
const ledger = Layer.succeed(Ledger, { charge: Effect.void })
const uses = MemoryStore.layer
const happened = () => ({ done: true })

describe('Program', () => {
  it('Should_Refuse_When_AHandWrittenLoopIsGiven', () => {
    expect(Program.make({ domain: sales, api, uses })).type.toBe<typeof program>()
    expect(Program.make({ domain: poll, api, uses })).type.toRaiseError()
  })

  it('Should_Refuse_When_APartIsInNoDomain', () => {
    expect(Program.make({ domain: invoice, api, uses })).type.toRaiseError(
      'is a part and not a domain; give it to Domain.make',
    )
  })

  it('Should_Refuse_When_AServiceIsGivenThatNoDomainAsksFor', () => {
    expect(Program.make({ domain: sales, api, uses: Layer.merge(uses, ledger) })).type.toRaiseError(
      'nothing asks for this service; remove its layer',
    )
  })

  it('Should_Refuse_When_TheStoreIsForgotten', () => {
    expect(Program.make({ domain: sales, api, uses: Layer.empty })).type.toRaiseError(
      'no layer gives this service',
    )
  })

  it('Should_Refuse_When_AnEndpointHasNoDoor', () => {
    expect(program.doors).type.not.toBeCallableWith(() => ({ sales: {} }))
  })

  it('Should_Refuse_When_ACommandHasNoDoor', () => {
    expect(program.doors(({ to }) => {
      const pay = to(Pay)({
        asks: ({ payload: { cents, id } }: { readonly payload: { readonly cents: number; readonly id: string } }) => ({
          id,
          command: Pay.make({ cents }),
        }),
        happened,
        refused: { AlreadyPaid: () => 'paid before' },
      })
      return { sales: { pay, pack: pay, refund: pay } }
    })).type.toRaiseError('has no door; open one, or stop asking it')
  })

  it('Should_Refuse_When_ADoorLeavesARefusalUnanswered', () => {
    program.doors((opening) => {
      const { to } = opening
      const asks = () => ({ id: '1', command: Pay.make({ cents: 1 }) })
      expect(to(Pay)).type.toBeCallableWith({ asks, happened, refused: { AlreadyPaid: () => 'paid before' } })
      expect(to(Pay)).type.not.toBeCallableWith({ asks, happened })
      expect(to(Pay)).type.not.toBeCallableWith({ asks, happened, refused: {} })
      return everyDoor(opening)
    })
  })

  it('Should_Refuse_When_ADoorDoesWorkOrSendsAnotherCommand', () => {
    program.doors((opening) => {
      const { to } = opening
      const refused = { TooHeavy: () => 'too heavy' }
      const packing = { id: '1', command: Pack.make({ cents: 1 }) }
      expect(to(Pack)).type.toBeCallableWith({ asks: () => packing, happened, refused })
      expect(to(Pack)).type.not.toBeCallableWith({ asks: () => Effect.succeed(packing), happened, refused })
      expect(to(Pack)).type.not.toBeCallableWith({
        asks: () => ({ id: '1', command: Refund.make({}) }),
        happened,
        refused,
      })
      return everyDoor(opening)
    })
  })

  it('Should_BeNoEffectAndNoLayer_When_Declared', () => {
    expect(declared).type.not.toBeAssignableTo<Effect.Effect<object, object, object>>()
    expect(declared).type.not.toBeAssignableTo<Layer.Layer<never, object, object>>()
    expect(Program.serve).type.toBeCallableWith(declared)
    expect(Program.serve).type.not.toBeCallableWith(poll)
  })
})
