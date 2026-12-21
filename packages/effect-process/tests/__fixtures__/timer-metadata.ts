import { Effect, Schema } from 'effect'

const TimerMetadata = Schema.Struct({
  id: Schema.optional(Schema.String),
  seq: Schema.optional(Schema.Finite),
  event: Schema.Unknown,
  delay: Schema.Finite,
  type: Schema.String,
  target: Schema.String,
  stateId: Schema.optional(Schema.String),
  occurrence: Schema.optional(Schema.Finite),
  scheduledAt: Schema.optional(Schema.Finite),
})

const TimerMetadataSnapshot = Schema.Struct({
  timers: Schema.optional(Schema.Array(TimerMetadata)),
})

export const withTimerMetadata = <T extends object>(snapshot: T) =>
  Effect.map(
    Schema.decodeUnknownEffect(TimerMetadataSnapshot)(snapshot),
    (metadata) => Object.assign(snapshot, metadata),
  )
