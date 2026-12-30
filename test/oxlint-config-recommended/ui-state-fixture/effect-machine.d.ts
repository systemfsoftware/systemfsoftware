declare module '@systemfsoftware/effect-machine' {
  export const Workflow: {
    readonly make: (options: {
      readonly name: string
      readonly command: unknown
      readonly decision: unknown
      readonly error: unknown
      readonly decide: (command: never) => unknown
    }) => unknown
  }
}
