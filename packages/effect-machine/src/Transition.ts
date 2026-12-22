import { Schema, SchemaGetter } from 'effect'
import { unchecked } from './internal/unchecked.js'
import type { UnknownInput } from './RuntimeValue.js'

const DirectiveBrand: unique symbol = Symbol('effect-machine/TransitionDirective')

export type TransitionDirective<State extends string = string, Context = unknown> =
  & Readonly<Record<'_tag', State>>
  & {
    readonly context: Context
    readonly [DirectiveBrand]: symbol
  }

type EncodedMember<Tag extends string, Context> = Readonly<Record<'_tag', Tag>> & { readonly context: Context }

export type EncodedDirective<States extends Record<string, Schema.Top>> = {
  [K in keyof States & string]: EncodedMember<K, Schema.Codec.Encoded<States[K]>>
}[keyof States & string]

export type StateContextUnion<States extends Record<string, Schema.Top>> = {
  [K in keyof States & string]: TransitionDirective<K, Schema.Schema.Type<States[K]>>
}[keyof States & string]

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

const isBranded = (value: unknown): value is object =>
  isObject(value) && Reflect.get(value, DirectiveBrand) === DirectiveBrand

const branded = <State extends string, Context>(
  target: State,
  context: Context,
): TransitionDirective<State, Context> => {
  const directive = { _tag: target, context }
  Object.defineProperty(directive, DirectiveBrand, { value: DirectiveBrand, enumerable: false })
  return unchecked<TransitionDirective<State, Context>>(directive)
}

const to = <const Target extends string, Context>(
  target: Target,
  context: Context,
): TransitionDirective<Target, Context> => branded(target, context)

const directiveMember = <Tag extends string, SchemaValue extends Schema.Top>(tag: Tag, schema: SchemaValue) => {
  type Context = Schema.Schema.Type<SchemaValue>
  const isContext = Schema.is(schema)
  const carriesState = (value: object): boolean =>
    Reflect.get(value, '_tag') === tag && isContext(Reflect.get(value, 'context'))
  const isMember = (value: unknown): value is TransitionDirective<Tag, Context> =>
    isBranded(value) && carriesState(value)
  const contextOf = (value: UnknownInput): Context => unchecked<EncodedMember<Tag, Context>>(value).context
  return Schema.Struct({ _tag: Schema.Literal(tag), context: schema }).pipe(
    Schema.decodeTo(Schema.declare(isMember), {
      decode: SchemaGetter.transform((value: UnknownInput) => branded(tag, contextOf(value))),
      encode: SchemaGetter.transform((value: UnknownInput) => ({ _tag: tag, context: contextOf(value) })),
    }),
  )
}

const directiveSchema = <States extends Record<string, Schema.Top>>(
  stateSchemas: States,
): Schema.Codec<
  StateContextUnion<States>,
  EncodedDirective<States>,
  Schema.Codec.DecodingServices<States[keyof States]>,
  Schema.Codec.EncodingServices<States[keyof States]>
> => {
  const members = Object.entries(stateSchemas).map(([tag, schema]) => directiveMember(tag, schema))
  return unchecked<
    Schema.Codec<
      StateContextUnion<States>,
      EncodedDirective<States>,
      Schema.Codec.DecodingServices<States[keyof States]>,
      Schema.Codec.EncodingServices<States[keyof States]>
    >
  >(Schema.Union(members))
}

export const Transition = {
  to,
  directiveSchema,
} as const
