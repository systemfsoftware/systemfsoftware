export type Key = string
export type Flags<T> = { [Key in keyof T]: T[Key] }
