import type { Effect, Schema } from 'effect'
import type { ActorStopped, Applied, EventDecodeRejected, TransitionRejected } from './errors.js'
import type { StateContext, StateSchemas } from './Machine.js'
import type { UnknownInput } from './RuntimeValue.js'
import type { SnapshotWire } from './Snapshot.js'

export type EventUnion<Events extends StateSchemas> = {
  [K in keyof Events & string]: Schema.Schema.Type<Events[K]>
}[keyof Events & string]

export type StateContextUnion<States extends StateSchemas> = {
  [K in keyof States & string]: StateContext<States, K>
}[keyof States & string]

export type StateUnion<States extends StateSchemas> = keyof States & string

export type AppliedFor<States extends StateSchemas> = {
  [K in StateUnion<States>]: Applied<K, StateContext<States, K>>
}[StateUnion<States>]

export interface ControlledActor<
  States extends StateSchemas,
  Events extends StateSchemas,
  Out,
  Err,
  OnDecisionErr,
> {
  readonly send: (
    rawEvent: UnknownInput,
  ) => Effect.Effect<
    AppliedFor<States>,
    TransitionRejected<EventUnion<Events>> | ActorStopped | EventDecodeRejected | OnDecisionErr,
    never
  >
  readonly snapshot: Effect.Effect<SnapshotWire, Schema.SchemaError, never>
  readonly awaitFinal: Effect.Effect<Out, Err, never>
}
