import { Schema, SchemaGetter } from 'effect'
import { unchecked } from './internal/unchecked.js'

type UnknownSchemaType = Schema.Schema.Type<Schema.Unknown>

const DirectiveBrand: unique symbol = Symbol('effect-machine/TransitionDirective')

export type TransitionDirective<State extends string = string, Context = unknown> =
  & Record<'_tag', State>
  & {
    readonly context: Context
    readonly [DirectiveBrand]: symbol
  }

export type EncodedDirective<States extends Record<string, Schema.Top>> = {
  [K in keyof States & string]: Record<'_tag', K> & {
    readonly context: Schema.Codec.Encoded<States[K]>
  }
}[keyof States & string]

export type StateContextUnion<States extends Record<string, Schema.Top>> = {
  [K in keyof States & string]: TransitionDirective<K, Schema.Schema.Type<States[K]>>
}[keyof States & string]

const branded = <State extends string, Context>(
  target: State,
  context: Context,
): TransitionDirective<State, Context> => ({
  _tag: target,
  context,
  [DirectiveBrand]: DirectiveBrand,
})

const to = <const Target extends string, Context>(
  target: Target,
  context: Context,
): TransitionDirective<Target, Context> => branded(target, context)

const directiveMember = <Tag extends string, SchemaValue extends Schema.Top>(tag: Tag, schema: SchemaValue) =>
  Schema.Struct({
    _tag: Schema.Literal(tag),
    context: schema,
  })

const directiveSchema = <States extends Record<string, Schema.Top>>(
  stateSchemas: States,
): Schema.Codec<StateContextUnion<States>, EncodedDirective<States>> => {
  const members = unchecked<readonly Schema.Constraint[]>(
    Object.entries(stateSchemas).map(([tag, schema]) => directiveMember(tag, schema)),
  )
  const union = Schema.Union(members)
  const decoded = union.pipe(
    Schema.decodeTo(Schema.Unknown, {
      decode: SchemaGetter.transform((value: UnknownSchemaType) => {
        const directive = unchecked<EncodedDirective<States>>(value)
        return branded(directive._tag, directive.context)
      }),
      encode: SchemaGetter.transform((value: UnknownSchemaType) => {
        const directive = unchecked<StateContextUnion<States>>(value)
        return {
          _tag: directive._tag,
          context: directive.context,
        }
      }),
    }),
  )
  return unchecked<Schema.Codec<StateContextUnion<States>, EncodedDirective<States>>>(decoded)
}

export const Transition = {
  to,
  directiveSchema,
} as const
