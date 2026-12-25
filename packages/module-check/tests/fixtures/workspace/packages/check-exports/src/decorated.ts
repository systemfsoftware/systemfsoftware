export const counted = <This, Args extends unknown[], Return>(
  method: (this: This, ...args: Args) => Return,
) => method

export class Orders {
  @counted
  total(): number {
    return 0
  }
}
