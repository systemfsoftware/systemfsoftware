import { Actor, Process } from '@systemfsoftware/effect-process'
import { Context, Effect, Layer, Schema } from 'effect'
import { expect, it } from 'tstyche'

class AnswerService extends Context.Service<AnswerService, number>()(
  '@systemfsoftware/effect-process/test/AnswerService',
) {}

const businessPredicate = (value: number): boolean => value > 0

class Decision extends Schema.TaggedClass<Decision, { readonly brand: unique symbol }>()('Decision', {}) {}
class Lifecycle extends Schema.TaggedClass<Lifecycle, { readonly brand: unique symbol }>()('Lifecycle', {}) {}

const closedLogic = Process.createEffectLogic({
  schemas: { input: Schema.Union([Decision, Lifecycle]) },
  effect: ({ input }) => Effect.succeed(input._tag),
})

const serviceLogic = Process.createEffectLogic(Effect.map(AnswerService, (answer) => answer))

class HostedActor extends Context.Service<HostedActor, Actor.EffectActor<typeof serviceLogic>>()(
  '@systemfsoftware/effect-process/test/HostedActor',
) {}

it('rejects a business predicate as process actor logic', () => {
  expect(Process.make).type.not.toBeCallableWith(businessPredicate)
})

it('accepts closed decision and lifecycle tags as process input', () => {
  expect(Process.make).type.toBeCallableWith(closedLogic, { input: Decision.make() })
  expect(Process.make).type.toBeCallableWith(closedLogic, { input: Lifecycle.make() })
})

it('keeps actor services visible to the composition root', () => {
  expect(Actor.layer(HostedActor, serviceLogic)).type.toBe<
    Layer.Layer<HostedActor, never, AnswerService>
  >()
})

it('refuses to erase a process service requirement', () => {
  expect(Process.make(serviceLogic)).type.not.toBeAssignableTo<
    Effect.Effect<Actor.EffectActor<typeof serviceLogic>, never, never>
  >()
})
