import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Ref from 'effect/Ref'
import { empty, storeIn } from './internal/memory.js'
import { Store } from './Store.js'

export const layer: Layer.Layer<Store> = Layer.effect(Store, Effect.map(Ref.make(empty), storeIn))
