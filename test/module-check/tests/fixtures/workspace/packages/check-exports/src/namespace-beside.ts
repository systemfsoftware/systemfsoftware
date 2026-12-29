export namespace Money {
  export const format = (cents: number) => (cents / 100).toFixed(2)
}
export const parseSku = (text: string) => text.trim()
