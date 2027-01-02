import { NodeHttpServer } from '@effect/platform-node'
import { MemoryStore, Program, Store } from '@systemfsoftware/effect-machine'
import { describe, it } from '@systemfsoftware/vitest'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as ErrorReporter from 'effect/ErrorReporter'
import * as Exit from 'effect/Exit'
import * as HttpClient from 'effect/http/HttpClient'
import * as HttpClientRequest from 'effect/http/HttpClientRequest'
import * as HttpServer from 'effect/http/HttpServer'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Scope from 'effect/Scope'
import * as TestClock from 'effect/testing/TestClock'
import { Thermometer, watching } from './fridge.js'
import { Measured } from './fridge.schema.js'
import { tillProgram } from './till-web.js'
import { right, tillWith } from './till.js'
import { OpenTill, PayIn, PayOut } from './till.schema.js'

const { shop } = tillWith(right)

const twoFridges = Program.make({ runs: { cellar: watching('cellar'), kitchen: watching('kitchen') } })

const listening = () => {
  const reported: Array<string> = []
  const reporter = ErrorReporter.layer([ErrorReporter.make(({ error }) => {
    reported.push(error.message)
  })])
  return { reported, reporter }
}

// A thermometer that notes who reads it. The one in the cellar is broken the first two times.
const thermometer = () => {
  const read: Array<string> = []
  const layer = Thermometer.layer({
    read: (fridge) =>
      Effect.suspend(() => {
        read.push(fridge)
        return fridge === 'cellar' && read.filter((each) => each === 'cellar').length < 3
          ? Effect.die('no answer from the wire')
          : Effect.succeed(Measured.make({ celsius: 4 }))
      }),
  })
  return { read, layer }
}

// A real server on a free port, and a client that asks it.
const serverAndClient = Effect.gen(function*() {
  const both = yield* Layer.build(NodeHttpServer.layerTest)
  return {
    server: Layer.succeed(HttpServer.HttpServer, Context.get(both, HttpServer.HttpServer)),
    client: Context.get(both, HttpClient.HttpClient),
  }
})

describe('Program', () => {
  it('Should_KeepEachMachineRunning_When_Launched', function*({ expect }) {
    const { layer, read } = thermometer()
    const kitchen = Program.make({ runs: { kitchen: watching('kitchen') } })
    yield* Layer.build(Program.layer({ program: kitchen, uses: layer }))
    yield* TestClock.adjust('150 seconds')
    yield* expect(read).toEqual(['kitchen', 'kitchen', 'kitchen'])
  })

  it('Should_ReportAndStartOnlyThatOneAgain_When_MachineCrashes', function*({ expect }) {
    const { layer, read } = thermometer()
    const { reported, reporter } = listening()
    yield* Layer.build(Program.layer({ program: twoFridges, uses: Layer.merge(layer, reporter) }))
    yield* TestClock.adjust('30 seconds')
    yield* expect({ read: read.toSorted(), reported }).toEqual({
      read: ['cellar', 'cellar', 'cellar', 'kitchen'],
      reported: ['"cellar" failed', '"cellar" failed'],
    })
  })

  it('Should_StopEverythingWithoutAReport_When_TheProcessStops', function*({ expect }) {
    const { layer, read } = thermometer()
    const { reported, reporter } = listening()
    const scope = yield* Scope.make()
    yield* Layer.buildWithScope(Program.layer({ program: twoFridges, uses: Layer.merge(layer, reporter) }), scope)
    yield* TestClock.adjust('30 seconds')
    const before = { read: [...read], reported: [...reported] }
    yield* Scope.close(scope, Exit.void)
    yield* TestClock.adjust('10 minutes')
    yield* expect({ read, reported }).toEqual(before)
  })

  it('Should_DeliverWhatIsDue_When_TheProgramHasADomain', function*({ expect }) {
    const store = Context.get(yield* Layer.build(MemoryStore.layer), Store.Store)
    const uses = Layer.succeed(Store.Store, store)
    const handle = Store.handle(shop)
    yield* Effect.all([
      handle({ id: '1', command: OpenTill.make({ till: 'a' }) }),
      handle({ id: '2', command: PayIn.make({ till: 'a', cents: 5 }) }),
      handle({ id: '3', command: PayOut.make({ till: 'a', slip: 's', cents: 5 }) }),
    ]).pipe(Effect.provide(uses))
    const { server } = yield* serverAndClient
    yield* Layer.build(Program.layer({ program: tillProgram, uses: Layer.merge(uses, server) }))
    yield* TestClock.adjust('2 seconds')
    yield* expect(Option.map(yield* store.answer('1:3/0'), () => 'printed')).toEqual(Option.some('printed'))
  })

  it('Should_AnswerOnAPort_When_TheProgramHasDoors', function*({ expect }) {
    const { client, server } = yield* serverAndClient
    yield* Layer.build(Program.layer({ program: tillProgram, uses: Layer.merge(MemoryStore.layer, server) }))
    const asked = HttpClientRequest.post('/open').pipe(
      HttpClientRequest.bodyText('{"id":"1","till":"a"}', 'application/json'),
    )
    const reply = yield* client.execute(asked)
    yield* expect({ status: reply.status, body: yield* reply.text }).toEqual({ status: 200, body: '{"events":1}' })
  })
})
