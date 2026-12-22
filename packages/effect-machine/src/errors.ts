import type { Schema } from 'effect'
import type { RuntimeValue, UnknownInput } from './RuntimeValue.js'

export type Applied<State extends string, Context> = Readonly<Record<'_tag', 'Applied'>> & {
  readonly state: State
  readonly context: Context
}

export type TransitionRejected<Event = unknown> = Readonly<Record<'_tag', 'TransitionRejected'>> & {
  readonly currentState: string
  readonly event: Event
}

export type ActorStopped = Readonly<Record<'_tag', 'ActorStopped'>>

export type EventDecodeRejected = Readonly<Record<'_tag', 'EventDecodeRejected'>> & {
  readonly rawEvent: UnknownInput
  readonly issue: Schema.SchemaError
}

export type LateRejectionEvent = Readonly<Record<'_tag', 'LateTaskRejection' | 'LateTimerRejection'>> & {
  readonly name: string
  readonly state: string
  readonly cause: RuntimeValue
}
