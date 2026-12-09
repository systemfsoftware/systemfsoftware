import { Effect } from 'effect'

export interface WrittenEvent<Raw> {
  readonly tag: string
  readonly raw: Raw
}

export interface InMemory<Event, Raw> {
  readonly events: ReadonlyArray<WrittenEvent<Raw>>
  readonly read: <Input>(input: Input) => Effect.Effect<Input>
  readonly write: (tag: string) => (event: Event, raw: Raw) => Effect.Effect<void>
}

export const inMemory = <Event, Raw>(): InMemory<Event, Raw> => {
  const events: Array<WrittenEvent<Raw>> = []
  return {
    events,
    read: (input) => Effect.succeed(input),
    write: (tag) => (_event, raw) => {
      events.push({ tag, raw })
      return Effect.void
    },
  }
}
