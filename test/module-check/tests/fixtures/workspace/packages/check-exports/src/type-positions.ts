export interface Priced {
  readonly price: number
}
export interface Line extends Priced {
  readonly sku: Sku
}
export type Sku = `sku-${string}`
export type Total = <Item extends Line>(items: readonly Item[]) => Amount
export class Basket implements Iterable<Line> {
  readonly lines: Line[] = [];
  [Symbol.iterator](): Iterator<Line> {
    return this.lines[Symbol.iterator]()
  }
}
export type Amount = number
export const total: Total = (items) => items.reduce((sum, item) => sum + item.price, 0)
export function isLine(value: unknown): value is Line {
  return typeof value === 'object'
}
export const first = (basket: Basket) => basket.lines[0]
export const emptyShape: keyof typeof defaults = 'price'
const defaults = { price: 0 } satisfies Priced
