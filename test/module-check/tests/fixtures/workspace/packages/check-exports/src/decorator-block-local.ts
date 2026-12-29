import { orderId } from './order-id.js'

export const tag = 1

export class Box {
  @orderId(() => {
    const tag = 2
    return tag
  })
  value = 1
}
