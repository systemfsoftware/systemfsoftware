import { orderId } from './order-id.js'

export type T = number

export class Box {
  m<T>(@orderId<T>('x') value: T) {
    return value
  }
}
