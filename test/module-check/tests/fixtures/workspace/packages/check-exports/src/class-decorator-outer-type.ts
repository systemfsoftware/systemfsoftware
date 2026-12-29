import { orderId } from './order-id.js'

export type T = number

@orderId<T>(1)
export class OnClass<T> {
  p?: T
}
