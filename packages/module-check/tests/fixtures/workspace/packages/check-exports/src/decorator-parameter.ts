import { orderId } from './order-id.js'

export const tag = 1

export class Box {
  @orderId((tag: number) => tag)
  value = 1
}
