import { Context, Effect, Layer } from 'effect'
import { dual } from 'effect/Function'
import {
  Actor as XStateActor,
  type AnyActorLogic,
  type AnyActorRef,
  type OutputFrom,
  type Snapshot,
  type SnapshotFrom,
  type Subscription,
} from 'xstate'
import { ActorStoppedError, causeFromError, type UnwrapEffectFailure } from './Errors.js'
import { make, type RequirementsFrom } from './Process.js'
import type { EffectActorOptions } from './Process.js'

export { ActorStoppedError, causeFromError, EffectFailure, type UnwrapEffectFailure } from './Errors.js'

export type EffectActor<TLogic extends AnyActorLogic> = XStateActor<TLogic>
export type { AnyActorRef }

export const send: {
  <TActor extends AnyActorRef>(event: Parameters<TActor['send']>[0]): (actor: TActor) => Effect.Effect<void>
  <TActor extends AnyActorRef>(actor: TActor, event: Parameters<TActor['send']>[0]): Effect.Effect<void>
} = dual(
  2,
  <TActor extends AnyActorRef>(
    actor: TActor,
    event: Parameters<TActor['send']>[0],
  ): Effect.Effect<void> => Effect.sync(() => actor.send(event)),
)

type UnknownToError<T, U = unknown> = [U] extends [T] ? Error : T

type ErrorFromActor<T> = SnapshotFrom<T> extends infer S
  ? S extends { readonly error: infer E } ? UnknownToError<UnwrapEffectFailure<E>> : never
  : never

type ActorSnapshot<T> = Snapshot<OutputFrom<T>, ErrorFromActor<T>>
type TerminalActorSnapshot<T> = Exclude<ActorSnapshot<T>, { readonly status: 'active' }>

const stoppedError = <TLogic extends AnyActorLogic>(actor: XStateActor<TLogic>): ActorStoppedError =>
  ActorStoppedError.make({
    actorId: actor.id,
    snapshot: actor.getSnapshot(),
    message: `Actor "${actor.id}" stopped before producing an outcome`,
  })

export const join = <TLogic extends AnyActorLogic>(
  actor: XStateActor<TLogic>,
): Effect.Effect<OutputFrom<TLogic>, ErrorFromActor<TLogic> | ActorStoppedError> =>
  Effect.callback((resume) => {
    const settle = (snapshot: TerminalActorSnapshot<TLogic>): void => {
      switch (snapshot.status) {
        case 'done':
          resume(Effect.succeed(snapshot.output))
          return
        case 'error':
          resume(Effect.failCause(causeFromError(snapshot.error)))
          return
        case 'stopped':
          resume(Effect.fail(stoppedError(actor)))
      }
    }
    const current: ActorSnapshot<TLogic> = actor.getSnapshot()
    if (current.status !== 'active') {
      settle(current)
      return
    }
    let subscription: Subscription | undefined
    const dispose = (): void => {
      subscription?.unsubscribe()
    }
    const next = (snapshot: ActorSnapshot<TLogic>): void => {
      if (snapshot.status === 'active') return
      dispose()
      settle(snapshot)
    }
    subscription = actor.subscribe({
      next,
      error: () => next(actor.getSnapshot()),
    })
    return Effect.sync(dispose)
  })

const dataFirstLayer = (args: IArguments): boolean => args.length > 0 && Context.isKey(args[0])

export const layer: {
  <TLogic extends AnyActorLogic>(
    logic: TLogic,
    options?: EffectActorOptions<TLogic>,
  ): <I>(
    service: Context.Key<I, EffectActor<TLogic>>,
  ) => Layer.Layer<I, never, RequirementsFrom<TLogic>>
  <I, TLogic extends AnyActorLogic>(
    service: Context.Key<I, EffectActor<TLogic>>,
    logic: TLogic,
    options?: EffectActorOptions<TLogic>,
  ): Layer.Layer<I, never, RequirementsFrom<TLogic>>
} = dual(
  dataFirstLayer,
  <I, TLogic extends AnyActorLogic>(
    service: Context.Key<I, EffectActor<TLogic>>,
    logic: TLogic,
    options?: EffectActorOptions<TLogic>,
  ): Layer.Layer<I, never, RequirementsFrom<TLogic>> => Layer.effect(service)(make(logic, options)),
)
