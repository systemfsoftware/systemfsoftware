import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Layer } from 'effect'

class Source extends Machine.Service<Source, {
  readonly read: () => Effect.Effect<string>
}>()('app/Source') {}

export const live = Source.layer({ read: () => Effect.succeed('ok') })
export type AnyLayer = Layer.Any
export type LooseLayer = Layer.Layer<any>
