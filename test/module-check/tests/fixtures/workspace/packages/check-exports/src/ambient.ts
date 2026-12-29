declare function now(): number
export const age = (since: number) => now() - since
export const stamp = () => ({ at: now(), age: age(0) })
