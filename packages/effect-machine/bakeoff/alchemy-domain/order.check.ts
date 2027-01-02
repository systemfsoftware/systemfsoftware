import { Story } from '@alchemy.run/domain/Story'
import * as Verify from '@alchemy.run/domain/Verify'
import * as NodeServices from '@effect/platform-node/NodeServices'
import * as Effect from 'effect/Effect'
import { OrderApi, OrderTaking, OrderTakingHandlers, Shop } from './order-taking/OrderTaking.model.ts'

const story = Story.make(OrderTaking, { layer: OrderTakingHandlers, stub: [Shop] })

export const check = () =>
  Verify.model(OrderTaking, {
    apis: [OrderApi],
    source: new URL('./order-taking/OrderTaking.model.ts', import.meta.url),
    story,
    depth: 1,
    instances: 1,
  }).pipe(Effect.provide(NodeServices.layer))
