import { Schema, SchemaGetter } from 'effect'

const DirectiveBrand: unique symbol = Symbol('effect-machine/TransitionDirective')

export interface TransitionDirective<State extends string = string, Context = unknown> {
  readonly _tag: State
  readonly context: Context
  readonly [DirectiveBrand]: true
}

export type EncodedDirective<States extends Record<string, Schema.Top>> = {
  [K in keyof States & string]: {
    readonly _tag: K
    readonly context: Schema.Codec.Encoded<States[K]>
  }
}[keyof States & string]

export type StateContextUnion<States extends Record<string, Schema.Top>> = {
  [K in keyof States & string]: TransitionDirective<K, Schema.Schema.Type<States[K]>>
}[keyof States & string]

const branded = <State extends string, Context>(
  target: State,
  context: Context,
): TransitionDirective<State, Context> => {
  const directive = { _tag: target, context } as TransitionDirective<State, Context>
  Object.defineProperty(directive, DirectiveBrand, {
    value: true,
    enumerable: false,
    configurable: false,
    writable: false,
  })
  return directive
}

const to = <const Target extends string, Context>(
  target: Target,
  context: Context,
): TransitionDirective<Target, Context> => branded(target, context)

const directiveSchema = <States extends Record<string, Schema.Top>>(
  stateSchemas: States,
): Schema.Codec<StateContextUnion<States>, EncodedDirective<States>> => {
  const members = Object.entries(stateSchemas).map(([tag, schema]) =>
    Schema.Struct({
      _tag: Schema.Literal(tag),
      context: schema,
    })
  )
  const union = members.length === 1
    ? members[0]!
    : Schema.Union(members as [typeof members[number], ...typeof members[number][]])
  const decoded = (union as unknown as Schema.Codec<EncodedDirective<States>, EncodedDirective<States>>).pipe(
    Schema.decodeTo(Schema.Unknown, {
      decode: SchemaGetter.transform((value: unknown) => {
        const directive = value as EncodedDirective<States>
        return branded(directive._tag, directive.context)
      }),
      encode: SchemaGetter.transform((value: unknown) => {
        const directive = value as StateContextUnion<States>
        return { _tag: directive._tag, context: directive.context } as EncodedDirective<States>
      }),
    }),
  )
  return decoded as unknown as Schema.Codec<StateContextUnion<States>, EncodedDirective<States>>
}

export const Transition = {
  to,
  directiveSchema,
} as const
