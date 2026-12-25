export type Item = number
export type ElementOf<T> = T extends ReadonlyArray<infer Item> ? Item : never
