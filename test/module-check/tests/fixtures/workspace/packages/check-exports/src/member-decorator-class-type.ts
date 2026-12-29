import { orderId } from './order-id.js'

export type T = number

export class Box<T> {
  @orderId<T>('x')
  m(value: T) {
    return value
  }
}
