import { NodeHttpClient, NodeRuntime } from '@effect/platform-node'
import { Store } from '@systemfsoftware/effect-machine'
import { Cause, Config, Console, Effect, Exit, FiberMap, Layer, Match, Option, Schedule } from 'effect'
import process from 'node:process'
import { carefulSale } from './careful-sale.ts'
import { Payments } from './payments.ts'
import { readmeSale } from './readme-sale.ts'
import { type Placed, Shop, shopStore } from './shop.ts'

/** Stops this worker for good just before or just after one save, so that it can be killed at that exact moment. */
const haltAt = (point: string) => {
  const halt = (at: string) => at === point ? Effect.andThen(Console.log('halted'), Effect.never) : Effect.void
  return Layer.effect(
    Store,
    Effect.map(Store, ({ load, save }) => ({
      load,
      save: (step, expected) =>
        halt(`before save ${step.revision}`).pipe(
          Effect.andThen(save(step, expected)),
          Effect.tap(() => halt(`after save ${step.revision}`)),
        ),
    })),
  ).pipe(Layer.provide(shopStore))
}

const CLAIM_AT_ONCE = 12

const work = Layer.effectDiscard(
  Effect.gen(function*() {
    const shop = yield* Shop
    const build = yield* Config.Literals(['readme', 'careful'], 'BUILD')
    const version = yield* Config.Int('VERSION')
    const running = yield* FiberMap.make<string>()

    const sell = (order: Placed) =>
      Match.value(build).pipe(
        Match.when('readme', () => readmeSale({ order, version })),
        Match.when('careful', () => carefulSale(order)),
        Match.exhaustive,
      )

    const serve = (order: Placed) =>
      shop.runStarted(order.id, process.pid, version).pipe(
        Effect.andThen(sell(order)),
        Effect.tap(({ outcome }) => shop.tell(order.id, outcome)),
        Effect.onExit((exit) =>
          Effect.andThen(
            shop.runEnded(
              order.id,
              process.pid,
              Exit.match(exit, {
                onSuccess: () => 'finished',
                onFailure: (cause) =>
                  Option.match(Cause.findErrorOption(cause), {
                    onNone: () => Cause.hasInterruptsOnly(cause) ? 'interrupted' : Cause.pretty(cause),
                    onSome: ({ _tag }) => _tag,
                  }),
              }),
            ),
            shop.release(process.pid, order.id),
          )
        ),
        Effect.ignoreCause,
      )

    yield* Effect.forkScoped(
      Effect.andThen(shop.renew(process.pid), shop.claim(process.pid, version, CLAIM_AT_ONCE)).pipe(
        Effect.flatMap(Effect.forEach((order) => FiberMap.run(running, order.id, serve(order)))),
        Effect.repeat(Schedule.spaced('50 millis')),
      ),
    )
    yield* Console.log('open')
  }),
)

NodeRuntime.runMain(
  Effect.gen(function*() {
    const folder = yield* Config.String('FOLDER')
    const url = yield* Config.String('PROVIDER')
    const halt = yield* Config.String('HALT').pipe(Config.withDefault('never'))
    return yield* Layer.launch(
      work.pipe(
        Layer.provide([haltAt(halt), Layer.provide(Payments.layer(url), NodeHttpClient.layerUndici)]),
        Layer.provide(Shop.layer(folder)),
      ),
    )
  }),
)
