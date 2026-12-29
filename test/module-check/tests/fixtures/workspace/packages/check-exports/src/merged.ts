export function sku(part: string): string
export function sku(part: number): string
export function sku(part: string | number): string {
  return `sku-${part}`
}

export class Order {
  readonly lines: Order.Line[] = []
}
export namespace Order {
  export interface Line {
    readonly sku: ReturnType<typeof sku>
  }
}
