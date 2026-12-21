import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Actor, Process } from '@systemfsoftware/effect-process'
import { Context, Effect, Layer } from 'effect'

const Feature = makeFeature({ it })

class AnswerService extends Context.Service<AnswerService, number>()(
  '@systemfsoftware/effect-process/test/actor-service/AnswerService',
) {}

const answerLogic = Process.createEffectLogic(Effect.map(AnswerService, (answer) => answer))

class HostedActor extends Context.Service<HostedActor, Actor.EffectActor<typeof answerLogic>>()(
  '@systemfsoftware/effect-process/test/actor-service/HostedActor',
) {}

Feature('Effect actors preserve services and scoped disposal')
  .withScenarioLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'An actor service remains available through the composition root',
      Gherkin.Do.pipe(
        When('a Layer-built actor joins its Effect result')('answer', () =>
          Effect.gen(function*() {
            const actor = yield* HostedActor
            return yield* Actor.join(actor)
          }).pipe(
            Effect.provide(Actor.layer(HostedActor, answerLogic)),
            Effect.provideService(AnswerService, 42),
          )),
        Then('the actor returns the service value')((s, expect) => expect(s.answer).toBe(42)),
      ),
    )

    scenario(
      'Runtime disposal interrupts a hosted Effect',
      Gherkin.Do.pipe(
        When('a never-ending actor leaves its owning scope')('run', () => {
          let interrupted = false
          const logic = Process.createEffectLogic(
            Effect.never.pipe(Effect.ensuring(Effect.sync(() => {
              interrupted = true
            }))),
          )
          return Effect.scoped(Effect.gen(function*() {
            yield* Process.make(logic)
            yield* Effect.yieldNow
          })).pipe(Effect.map(() => ({ interrupted })))
        }),
        Then('the hosted Effect runs its interruption finalizer')((s, expect) =>
          expect(s.run).toEqual({ interrupted: true })
        ),
      ),
    )
  })
