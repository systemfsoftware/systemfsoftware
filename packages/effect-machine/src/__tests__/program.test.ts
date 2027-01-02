import { MemoryStore, Program, Store } from '@systemfsoftware/effect-machine'
import { describe, it } from '@systemfsoftware/vitest'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as ErrorReporter from 'effect/ErrorReporter'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Ref from 'effect/Ref'
import { TillApi } from './till-api.js'
import { right, tillWith } from './till.js'
import { OpenTill, PayIn, PayOut } from './till.schema.js'

const { shop } = tillWith(right)

const programOn = (uses: Layer.Layer<Store.Store>) =>
  Program.make({ domain: shop, api: TillApi, uses }).doors(({ to }) => ({
    till: {
      open: to(OpenTill)({
        asks: ({ payload: { id, till } }) => ({ id, command: OpenTill.make({ till }) }),
        happened: (events) => ({ events: events.length }),
        refused: { IsOpen: (refusal) => refusal },
      }),
      payIn: to(PayIn)({
        asks: ({ payload: { cents, id, till } }) => ({ id, command: PayIn.make({ till, cents }) }),
        happened: (events) => ({ events: events.length }),
        refused: { IsShut: (refusal) => refusal },
      }),
      payOut: to(PayOut)({
        asks: ({ payload: { cents, id, slip, till } }) => ({ id, command: PayOut.make({ till, slip, cents }) }),
        happened: (events) => ({ events: events.length }),
        refused: {
          IsShut: (refusal) => refusal,
          TooLittle: (refusal) => refusal,
          NeedsManager: (refusal) => refusal,
        },
      }),
    },
  }))

const started = Effect.fnUntraced(function*(uses: Layer.Layer<Store.Store> = MemoryStore.layer) {
  const reported: Array<string> = []
  const reporter = ErrorReporter.layer([ErrorReporter.make(({ error, severity }) => {
    if (severity !== 'Info') reported.push(`${severity}: ${error.message}`)
  })])
  const { deliver, fetch } = yield* Effect.acquireRelease(
    Effect.sync(() => Program.serve(programOn(Layer.merge(uses, reporter)))),
    ({ close }) => Effect.promise(close),
  )
  return {
    reported,
    deliver: Effect.promise(deliver),
    post: Effect.fnUntraced(function*(path: string, body: string) {
      const headers = { 'content-type': 'application/json' }
      const reply = yield* Effect.promise(() =>
        fetch(new Request(`http://till${path}`, { method: 'POST', headers, body }))
      )
      return { status: reply.status, body: yield* Effect.promise(() => reply.text()) }
    }),
  }
})

const openA = '{"id":"1","till":"a"}'

describe('Program', () => {
  it('Should_ReplyAsTheDoorSays_When_TheCommandIsAccepted', function*({ expect }) {
    const { post } = yield* started()
    yield* expect(yield* post('/open', openA)).toEqual({ status: 200, body: '{"events":1}' })
  })

  it('Should_ReplyWithTheDeclaredErrorAndReportNothing_When_TheCommandIsRefused', function*({ expect }) {
    const { post, reported } = yield* started()
    const refused = yield* post('/in', '{"id":"1","till":"a","cents":5}')
    yield* expect({ ...refused, reported }).toEqual({ status: 409, body: '{"_tag":"IsShut"}', reported: [] })
  })

  it('Should_ReplyTheSame_When_TheRequestIsRepeated', function*({ expect }) {
    const { post } = yield* started()
    const first = yield* post('/open', openA)
    yield* expect(yield* post('/open', openA)).toEqual(first)
  })

  it('Should_Reply409AndReport_When_AnIdIsReusedForAnotherCommand', function*({ expect }) {
    const { post, reported } = yield* started()
    yield* post('/open', openA)
    const reused = yield* post('/open', '{"id":"1","till":"b"}')
    yield* expect({ ...reused, reported }).toEqual({
      status: 409,
      body: '',
      reported: ['Error: the command "OpenTill" failed'],
    })
  })

  it('Should_Reply503AndReport_When_TheStoreIsUnavailable', function*({ expect }) {
    const down = Effect.fail(Store.Unavailable.make({ cause: 'down' }))
    const { post, reported } = yield* started(
      Layer.succeed(Store.Store, {
        answer: () => down,
        read: () => down,
        save: () => down,
        next: () => down,
        move: () => down,
        aside: down,
      }),
    )
    const reply = yield* post('/open', openA)
    yield* expect({ ...reply, reported }).toEqual({
      status: 503,
      body: '',
      reported: ['Error: the command "OpenTill" failed'],
    })
  })

  it('Should_RunTheRestThatIsDue_When_OneDeliveryFails', function*({ expect }) {
    const store = Context.get(yield* Layer.build(MemoryStore.layer), Store.Store)
    const { deliver, post, reported } = yield* started(Layer.succeed(Store.Store, store))
    yield* store.save({
      id: 'old',
      asked: null,
      answer: null,
      writes: [],
      causes: [{
        id: 'old/0',
        until: { _tag: 'At', time: 0 },
        command: null,
        trail: { asked: null, answer: null, at: 0, refusals: [] },
      }],
    })
    yield* post('/open', openA)
    yield* post('/in', '{"id":"2","till":"a","cents":5}')
    yield* post('/out', '{"id":"3","till":"a","slip":"s","cents":5}')
    yield* deliver
    const waiting = Option.map(yield* store.next(Number.MAX_SAFE_INTEGER), ({ id }) => id)
    const printed = Option.isSome(yield* store.answer('1:3/0'))
    yield* expect({ printed, reported, waiting }).toEqual({
      printed: true,
      reported: ['Error: a delivery failed'],
      waiting: Option.some('old/0'),
    })
  })

  it('Should_BuildEachLayerOnce_When_RequestsAndDeliveriesUseIt', function*({ expect }) {
    const built = yield* Ref.make(0)
    const counted = Layer.effectDiscard(Ref.update(built, (times) => times + 1))
    const { deliver, post } = yield* started(Layer.merge(MemoryStore.layer, counted))
    yield* post('/open', openA)
    yield* deliver
    yield* expect(yield* Ref.get(built)).toBe(1)
  })
})
