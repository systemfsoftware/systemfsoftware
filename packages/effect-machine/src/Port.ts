import { Clock, Context, Duration, Effect, Layer, Schema } from 'effect'
import type * as Scope from 'effect/Scope'

const PerformTypeId: unique symbol = Symbol('effect-machine/Perform')
const KeyTypeId: unique symbol = Symbol('effect-machine/IdempotencyKey')
const ReadOnlyTypeId: unique symbol = Symbol('effect-machine/ReadOnly')

type Top<A = unknown> = A

export type Tagged = Readonly<Record<'_tag', string>>

export type JsonSchema = Schema.Constraint & {
  readonly DecodingServices: never
  readonly EncodingServices: never
}

export type TaggedSchema = JsonSchema & { readonly Type: Tagged }

/** Names one write. The machine makes it, and repeats it when the same write runs again after a crash. */
export type IdempotencyKey = string & { readonly [KeyTypeId]: typeof KeyTypeId }

const isKey = (_key: string): _key is IdempotencyKey => true

/** A request for work, as data. Nothing runs until the machine has saved the step that asked for it. */
export interface Command<Tag extends string = string, Input = unknown> {
  readonly port: Tag
  readonly input: Input
}

/** The service that a port's layer provides and that a machine using the port requires. */
export interface Performs<Tag extends string> {
  readonly [PerformTypeId]: Tag
}

type Perform<Fact, Needs> = (input: Schema.Json, key: string) => Effect.Effect<Fact, never, Needs>

/** One kind of work a machine can ask for. Only a running machine can perform it. */
export interface Port<Tag extends string, Input extends JsonSchema, Fact extends TaggedSchema, Needs> {
  readonly tag: Tag
  readonly input: Input
  readonly make: (input: Input['Type']) => Command<Tag, Input['Type']>
  readonly [PerformTypeId]: Perform<Fact['Type'], Needs>
}

export interface AnyPort {
  readonly tag: string
  readonly input: JsonSchema
  readonly [PerformTypeId]: Perform<Tagged, Top>
}

export type FactOf<P extends AnyPort> = Effect.Success<ReturnType<P[typeof PerformTypeId]>>

export type NeedsOf<P extends AnyPort> = Effect.Services<ReturnType<P[typeof PerformTypeId]>>

export type CommandOf<P extends AnyPort> = P extends AnyPort ? Command<P['tag'], P['input']['Type']> : never

/** What only a service declared with {@link ReadOnly} has. */
export interface ReadOnlyService {
  readonly [ReadOnlyTypeId]: typeof ReadOnlyTypeId
}

export interface ReadOnlyClass<Self, Id extends string, Shape> extends Context.Service<Self, Shape> {
  new(_: never): Context.ServiceClass.Shape<Id, Shape> & ReadOnlyService
  readonly key: Id
}

export interface ReadPort<Tag extends string, Input extends JsonSchema, Fact extends TaggedSchema>
  extends Port<Tag, Input, Fact, Performs<Tag>>
{
  /** How to perform this read. It may run again after a crash. */
  readonly readLayer: <R extends ReadOnlyService = never>(
    perform: (input: Input['Type']) => Effect.Effect<Fact['Type'], never, R>,
  ) => Layer.Layer<Performs<Tag>, never, R>
}

export interface WritePort<Tag extends string, Input extends JsonSchema, Fact extends TaggedSchema>
  extends Port<Tag, Input, Fact, Performs<Tag>>
{
  /** How to perform this write. It may run again after a crash, always with the same key. */
  readonly writeLayer: <R>(
    perform: (input: Input['Type'], key: IdempotencyKey) => Effect.Effect<Fact['Type'], never, R>,
  ) => Layer.Layer<Performs<Tag>, never, Exclude<R, Scope.Scope>>
}

const At = Schema.Struct({ at: Schema.Finite })

export type TimerPort<Tag extends string> = Port<Tag, typeof At, Schema.TaggedStruct<Tag, {}>, never>

export interface PortDeclaration<Tag extends string, Input extends JsonSchema, Fact extends TaggedSchema> {
  readonly tag: Tag
  /** What a command for this port carries. */
  readonly input: Input
  /** Everything the work can answer, failures included. */
  readonly fact: Fact
}

const performerOf = <Tag extends string, Fact>(tag: Tag) =>
  Context.Service<Performs<Tag>, Perform<Fact, never>>(`@systemfsoftware/effect-machine/${tag}`)

const portOf = <const Tag extends string, Input extends JsonSchema, Fact extends TaggedSchema>(
  { tag, input, fact }: PortDeclaration<Tag, Input, Fact>,
): ReadPort<Tag, Input, Fact> & WritePort<Tag, Input, Fact> => {
  const layer = <R>(
    perform: (input: Input['Type'], key: IdempotencyKey) => Effect.Effect<Fact['Type'], never, R>,
  ): Layer.Layer<Performs<Tag>, never, Exclude<R, Scope.Scope>> =>
    Layer.effect(
      performerOf<Tag, Fact['Type']>(tag),
      Effect.map(Effect.context<Exclude<R, Scope.Scope>>(), (context) => (json: Schema.Json, key: string) =>
        Effect.gen(function*() {
          if (!isKey(key)) {
            return yield* Effect.die('unreachable')
          }
          const decoded = yield* Effect.orDie(Schema.decodeEffect(Schema.toCodecJson(input))(json))
          return yield* Effect.filterOrElse(
            perform(decoded, key),
            Schema.is(fact),
            () =>
              Effect.die(new TypeError(`${tag} answered with a fact it did not declare`)),
          )
        }).pipe(Effect.scoped, Effect.provideContext(context))),
    )
  return {
    tag,
    input,
    make: (value) => ({ port: tag, input: value }),
    readLayer: layer,
    writeLayer: layer,
    [PerformTypeId]: (json, key) =>
      Effect.flatMap(performerOf<Tag, Fact['Type']>(tag), (perform) => perform(json, key)),
  }
}

/** Declares work that only looks something up, what it takes, and the facts it can answer with. */
export const read = <const Tag extends string, Input extends JsonSchema, Fact extends TaggedSchema>(
  declaration: PortDeclaration<Tag, Input, Fact>,
): ReadPort<Tag, Input, Fact> => portOf(declaration)

/** Declares work that changes something outside, what it takes, and the facts it can answer with. */
export const write = <const Tag extends string, Input extends JsonSchema, Fact extends TaggedSchema>(
  declaration: PortDeclaration<Tag, Input, Fact>,
): WritePort<Tag, Input, Fact> => portOf(declaration)

/** Declares a timer. Once the clock reaches `at`, it answers with a fact that carries its own tag. */
export const timer = <const Tag extends string>(tag: Tag): TimerPort<Tag> => ({
  tag,
  input: At,
  make: (input) => ({ port: tag, input }),
  [PerformTypeId]: (json) =>
    Effect.gen(function*() {
      const { at } = yield* Effect.orDie(Schema.decodeUnknownEffect(At)(json))
      const now = yield* Clock.currentTimeMillis
      yield* Effect.sleep(Duration.millis(Math.max(0, at - now)))
      return Schema.TaggedStruct(tag, {}).make({})
    }),
})

const isReadOnlyClass = <Self, Id extends string, Shape>(
  service: Context.ServiceClass<Self, Id, Shape>,
): service is Context.ServiceClass<Self, Id, Shape> & ReadOnlyClass<Self, Id, Shape> => service.key.length >= 0

/** Declares a service that changes nothing outside. A read may use only services declared this way. */
export const ReadOnly = <Self, Shape>() => <const Id extends string>(id: Id): ReadOnlyClass<Self, Id, Shape> => {
  const service = Context.Service<Self, Shape>()(id)
  if (!isReadOnlyClass(service)) throw new TypeError('unreachable')
  return service
}

const isPerformOf = <P extends AnyPort>(perform: Perform<Tagged, Top>): perform is Perform<FactOf<P>, NeedsOf<P>> =>
  typeof perform === 'function'

/** How the running machine reaches a port's layer. Not part of the package's exports. */
export const performOf = <P extends AnyPort>(port: P): Perform<FactOf<P>, NeedsOf<P>> => {
  const perform = port[PerformTypeId]
  if (!isPerformOf<P>(perform)) throw new TypeError('unreachable')
  return perform
}
