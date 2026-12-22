declare module '@systemfsoftware/effect-machine' {
  export namespace Machine {
    export type Handler = () => unknown
    export interface ServiceClass<Shape> {
      new(): object
      readonly layer: (live: Shape) => unknown
      readonly use: <A>(f: (service: Shape) => A) => A
    }
    export const Service: <Self, Shape>() => (id: string) => ServiceClass<Shape>
    export const work: (
      state: unknown,
      options: {
        readonly run: () => unknown
        readonly answer: unknown
        readonly within: () => number
        readonly on: Readonly<Record<string, Handler>>
      },
    ) => unknown
    export const wait: (
      state: unknown,
      options: {
        readonly signals: ReadonlyArray<unknown>
        readonly within: () => number
        readonly on: Readonly<Record<string, Handler>>
      },
    ) => unknown
    export const make: (spec: {
      readonly outcomes: ReadonlyArray<unknown>
      readonly start: () => unknown
      readonly states: Readonly<Record<string, unknown>>
    }) => unknown
    export const run: (
      machine: unknown,
      options: { readonly input: unknown; readonly signals: unknown; readonly layer: unknown },
    ) => unknown
  }
}
