type RuntimeValue = object | string | number | boolean | bigint | symbol | null | undefined

declare module 'xstate' {
  /** @internal */
  export type AnyStateMachine = RuntimeValue
  /** @internal */
  export type Snapshot<T> = {
    readonly status?: string
    readonly value?: RuntimeValue
    readonly context?: RuntimeValue
    readonly output?: RuntimeValue
    readonly error?: RuntimeValue
    readonly [key: string]: RuntimeValue
  }
  /** @internal */
  export function setup(config: RuntimeValue): {
    createMachine(config: RuntimeValue): RuntimeValue
  }
}

declare module '@xstate/effect' {
  import type { Cause, Effect } from 'effect'
  /** @internal */
  export function causeFromError(error: RuntimeValue): Cause.Cause<RuntimeValue>
  /** @internal */
  export function createEffectLogic(config: {
    readonly effect: (args: { readonly input: RuntimeValue }) => Effect.Effect<RuntimeValue, RuntimeValue, RuntimeValue>
  }): RuntimeValue
  /** @internal */
  export function createEffectActor(
    logic: RuntimeValue,
    options?: { readonly snapshot?: RuntimeValue },
  ): Effect.Effect<RuntimeValue, never, never>
  /** @internal */
  export function createSnapshotCodec(
    machine: RuntimeValue,
    schema: RuntimeValue,
  ): {
    encode(snapshot: RuntimeValue): Effect.Effect<string, RuntimeValue, never>
    decode(json: string): Effect.Effect<RuntimeValue, RuntimeValue, never>
  }
}
