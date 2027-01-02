import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import type { Handler, Handling } from '../Handling.js'
import type { SchemaOf } from '../Part.js'
import type { TaggedSchema } from '../TaggedData.js'

/** @internal */
export const answersOf = (
  { errors, events }: {
    readonly errors: ReadonlyArray<TaggedSchema>
    readonly events: ReadonlyArray<TaggedSchema>
  },
) =>
  Schema.toCodecJson(
    Schema.Union([
      Schema.TaggedStruct('Accepted', { events: Schema.Array(Schema.Union(events)) }),
      Schema.TaggedStruct('Refused', { refusal: Schema.Union(errors) }),
    ]),
  )

/** @internal */
export const handlerOf = <Command, Failure, Services>(
  { commands, handle }: {
    readonly commands: ReadonlyArray<SchemaOf<Command>>
    readonly handle: (command: Command) => Handling<Failure, Services>
  },
): Handler<Failure, Services> => {
  const accepts = Schema.is(Schema.Union(commands))
  return (command) => accepts(command) ? Option.some(handle(command)) : Option.none()
}
