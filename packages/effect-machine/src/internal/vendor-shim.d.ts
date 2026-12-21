declare module 'xstate' {
  export type AnyStateMachine = unknown
  export type Snapshot<T> = {
    readonly status?: string
    readonly value?: unknown
    readonly context?: unknown
    readonly output?: unknown
    readonly error?: unknown
    readonly [key: string]: unknown
  }
  export function setup(config: unknown): {
    createMachine(config: unknown): unknown
  }
}

declare module '@xstate/effect' {
  import type { Cause, Effect } from 'effect'
  export function causeFromError(error: unknown): Cause.Cause<unknown>
  export function createEffectLogic(config: {
    readonly effect: (args: { readonly input: unknown }) => Effect.Effect<unknown, unknown, never>
  }): unknown
  export function createEffectActor(
    logic: unknown,
    options?: { readonly snapshot?: unknown },
  ): Effect.Effect<unknown, never, never>
  export function createSnapshotCodec(
    machine: unknown,
    schema: unknown,
  ): {
    encode(snapshot: unknown): Effect.Effect<string, unknown, never>
    decode(json: string): Effect.Effect<unknown, unknown, never>
  }
}
