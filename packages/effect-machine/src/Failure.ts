import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import * as ErrorReporter from 'effect/ErrorReporter'
import { dual } from 'effect/Function'
import * as Schema from 'effect/Schema'
import { jsonText } from './internal/JsonText.js'

declare const DefectBrand: unique symbol

type Top<A = unknown> = A

/**
 * A broken invariant of our own code, carrying `Fatal` severity for the error
 * reporter. Construct one with the `Defect` class factory below.
 */
export interface Defect {
  readonly [DefectBrand]: true
  readonly [ErrorReporter.severity]: 'Fatal'
}

/**
 * Declares a defect class for `Failure.die`.
 *
 * @example
 * class ImpossibleState extends Failure.Defect('ImpossibleState', { detail: Schema.String }) {}
 */
export const Defect: {
  <Tag extends string, const Fields extends Schema.Struct.Fields>(
    tag: Tag,
    fields: Fields,
  ): Schema.Class<
    Top,
    Schema.TaggedStruct<Tag, Fields & { readonly [ErrorReporter.severity]: Schema.tag<'Fatal'> }>,
    Cause.YieldableError & Defect
  >
  <Tag extends string>(tag: Tag): <const Fields extends Schema.Struct.Fields>(
    fields: Fields,
  ) => Schema.Class<
    Top,
    Schema.TaggedStruct<Tag, Fields & { readonly [ErrorReporter.severity]: Schema.tag<'Fatal'> }>,
    Cause.YieldableError & Defect
  >
} = dual(
  2,
  <Tag extends string, const Fields extends Schema.Struct.Fields>(
    tag: Tag,
    fields: Fields,
  ): Schema.Class<
    Top,
    Schema.TaggedStruct<Tag, Fields & { readonly [ErrorReporter.severity]: Schema.tag<'Fatal'> }>,
    Cause.YieldableError & Defect
  > => {
    const fieldsWithSeverity = {
      ...fields,
      [ErrorReporter.severity]: Schema.tag('Fatal'),
    }
    return Schema.TaggedError<Top, Defect>()(tag, fieldsWithSeverity)
  },
)

/**
 * The one way to raise a defect. Takes only a class declared with `Defect`:
 * anything else is refused with the reminder that a failure which can happen
 * while our own code has no bug must travel as a typed error.
 */
export function die(defect: Defect): Effect.Effect<never, never, never>
export function die(
  defect: { readonly 'this failure can happen without a bug: return it as a typed error': never },
): never
export function die(
  defect: Defect | { readonly 'this failure can happen without a bug: return it as a typed error': never },
): Effect.Effect<never, never, never> {
  return Effect.failCause(Cause.fromReasons<never>([Cause.makeDieReason(defect)]))
}

/**
 * Wraps a typed failure at a port in the port's own error, which must hold the
 * caught failure in its `cause` field. Interruptions pass through untouched
 * and defects stay defects.
 */
export const wrap: {
  <A, E, R, E2 extends { readonly cause: Top }>(
    operation: Effect.Effect<A, E, R>,
    toError: (error: E) => E2,
  ): Effect.Effect<A, E2, R>
  <E, E2 extends { readonly cause: Top }>(
    toError: (error: E) => E2,
  ): <A, R>(operation: Effect.Effect<A, E, R>) => Effect.Effect<A, E2, R>
} = dual(
  2,
  <A, E, R, E2 extends { readonly cause: Top }>(
    operation: Effect.Effect<A, E, R>,
    toError: (error: E) => E2,
  ): Effect.Effect<A, E2, R> => Effect.mapError(operation, toError),
)

const bestEffortWarning = (cause: Top): Error =>
  Object.assign(new Error('best-effort operation failed', { cause }), {
    [ErrorReporter.severity]: 'Warn' as const,
  })

/**
 * Lets a typed failure of work whose loss is acceptable be reported at `Warn`
 * and continues. Interruptions pass and defects stay defects.
 */
export const bestEffort = <A, E, R>(
  operation: Effect.Effect<A, E, R>,
): Effect.Effect<void, never, R> =>
  Effect.matchEffect(operation, {
    onSuccess: () => Effect.void,
    onFailure: (error) => ErrorReporter.report(Cause.fail(bestEffortWarning(error))),
  })

/**
 * JSON text for a value already proven to be JSON: `Schema.Json` or a plain
 * record of it. Refinements and transforms use `Schema.encodeEffect` so
 * their `SchemaError` travels.
 */
export const encodeJson = (value: Schema.Json): string => jsonText(value)

/**
 * Like `bestEffort`, but answers a typed failure with `fallback`.
 */
export const bestEffortOr: {
  <A, E, R>(operation: Effect.Effect<A, E, R>, fallback: A): Effect.Effect<A, never, R>
  <A>(fallback: A): <E, R>(operation: Effect.Effect<A, E, R>) => Effect.Effect<A, never, R>
} = dual(
  2,
  <A, E, R>(operation: Effect.Effect<A, E, R>, fallback: A): Effect.Effect<A, never, R> =>
    Effect.matchEffect(operation, {
      onSuccess: (value) => Effect.succeed(value),
      onFailure: (error) => ErrorReporter.report(Cause.fail(bestEffortWarning(error))).pipe(Effect.as(fallback)),
    }),
)
