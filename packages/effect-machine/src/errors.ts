import type { Schema } from 'effect'

export interface Applied<State extends string, Context> {
  readonly _tag: 'Applied'
  readonly state: State
  readonly context: Context
}

export interface TransitionRejected<Event = unknown> {
  readonly _tag: 'TransitionRejected'
  readonly currentState: string
  readonly event: Event
}

export interface ActorStopped {
  readonly _tag: 'ActorStopped'
}

export interface EventDecodeRejected {
  readonly _tag: 'EventDecodeRejected'
  readonly rawEvent: unknown
  readonly issue: Schema.SchemaError
}

export interface LateRejectionEvent {
  readonly _tag: 'LateTaskRejection' | 'LateTimerRejection'
  readonly name: string
  readonly state: string
  readonly cause: unknown
}
