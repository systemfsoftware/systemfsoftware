import { MemoryStore, Program, Web } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import type * as HttpServer from 'effect/http/HttpServer'
import * as Layer from 'effect/Layer'
import { describe, expect, it } from 'tstyche'

import { api, declared, everyDoor, program } from './samples/Program.fixture.js'
import { Pack, Pay, Refund } from './samples/Shop.fixture.js'

declare const server: Layer.Layer<HttpServer.HttpServer>
declare const withoutDomain: Program.Program<never, never, never, 'watch'>
const uses = MemoryStore.layer
const happened = () => ({ done: true })
const opened = Web.open({ program, api })

describe('Web', () => {
  it('Should_Refuse_When_AnEndpointHasNoDoor', () => {
    expect(opened).type.not.toBeCallableWith(() => ({ sales: {} }))
  })

  it('Should_Refuse_When_ACommandHasNoDoor', () => {
    expect(opened(({ to }) => {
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
    opened((opening) => {
      const { to } = opening
      const asks = () => ({ id: '1', command: Pay.make({ cents: 1 }) })
      expect(to(Pay)).type.toBeCallableWith({ asks, happened, refused: { AlreadyPaid: () => 'paid before' } })
      expect(to(Pay)).type.not.toBeCallableWith({ asks, happened })
      expect(to(Pay)).type.not.toBeCallableWith({ asks, happened, refused: {} })
      return everyDoor(opening)
    })
  })

  it('Should_Refuse_When_ADoorDoesWorkOrSendsAnotherCommand', () => {
    opened((opening) => {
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

  it('Should_Refuse_When_TheProgramHasNoDomain', () => {
    expect(Web.open({ program: withoutDomain, api })).type.toRaiseError(
      'this program has no domain that a door could send to',
    )
  })

  it('Should_Refuse_When_AProgramStartsWithoutItsDoors', () => {
    expect(Web.serve({ program, uses })).type.toRaiseError('has no door; open one, or stop asking it')
    expect(Program.layer({ program, uses })).type.toRaiseError('has no door; open one, or stop asking it')
  })

  it('Should_AskForAServerOnlyToListen_When_TheProgramHasDoors', () => {
    expect(Web.serve({ program: declared, uses })).type.toBe<Web.Served>()
    expect(Web.serve({ program: declared, uses: Layer.merge(uses, server) })).type.toRaiseError(
      'nothing asks for this service; remove its layer',
    )
    expect(Program.layer({ program: declared, uses: Layer.merge(uses, server) })).type.toBe<Layer.Layer<never>>()
    expect(Program.layer({ program: declared, uses })).type.toRaiseError('no layer gives this service')
  })
})
