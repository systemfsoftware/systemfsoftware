import * as Cause from 'effect/Cause'
import * as Data from 'effect/Data'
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

type DefectStruct<Tag extends string, Fields extends Schema.Struct.Fields> = Schema.TaggedStruct<
  Tag,
  Fields & { readonly [ErrorReporter.severity]: Schema.tag<'Fatal'> }
>

type DefectClass<Tag extends string, Fields extends Schema.Struct.Fields> = Schema.Class<
  Defect,
  DefectStruct<Tag, Fields>,
  Cause.YieldableError & Defect
>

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
  ): DefectClass<Tag, Fields>
  <Tag extends string>(tag: Tag): <const Fields extends Schema.Struct.Fields>(
    fields: Fields,
  ) => DefectClass<Tag, Fields>
} = dual(
  2,
  <Tag extends string, const Fields extends Schema.Struct.Fields>(
    tag: Tag,
    fields: Fields,
  ): DefectClass<Tag, Fields> => {
    const fieldsWithSeverity = {
      ...fields,
      [ErrorReporter.severity]: Schema.tag('Fatal'),
    }
    return Schema.TaggedError<Defect, Defect>()(tag, fieldsWithSeverity)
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
 * caught failure in its `cause` field. A port wraps once; inner layers let the
 * failure travel unchanged instead of wrapping it again. Interruptions pass
 * through untouched and defects stay defects.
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

const isReportableObject = (value: Top): value is object => typeof value === 'object' && value !== null

const attributesOf = (cause: Top): Readonly<Record<string, Top>> =>
  isReportableObject(cause) ? ErrorReporter.getAttributes(cause) : {}

class BestEffortWarning extends Data.TaggedError('@systemfsoftware/effect-machine/Failure/BestEffortWarning')<{
  readonly operation: string
  readonly cause: Top
}> {
  override readonly [ErrorReporter.severity] = 'Warn' as const
  override message = `best-effort operation failed: ${this.operation}`
  override readonly [ErrorReporter.attributes] = {
    ...attributesOf(this.cause),
    operation: this.operation,
  }
  override readonly [ErrorReporter.ignore] = ErrorReporter.isIgnored(this.cause)
}

const reportBestEffort = (operation: string, error: Top): Effect.Effect<void> =>
  new BestEffortWarning({ operation, cause: error }).pipe(Cause.fail, ErrorReporter.report)

/**
 * Lets a typed failure of work whose loss is acceptable be reported at `Warn`
 * and continues. The operation name is required so the report says what was
 * lost; it is kept in the message and in the report's `operation` attribute.
 * Attributes already on the failure are kept, the severity becomes `Warn`, and
 * an ignored failure stays ignored. Interruptions pass and defects stay defects.
 */
export const bestEffort =
  (operation: string) => <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<void, never, R> =>
    Effect.matchEffect(effect, {
      onSuccess: () => Effect.void,
      onFailure: (error) => reportBestEffort(operation, error),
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
  <A, E, R>(effect: Effect.Effect<A, E, R>, operation: string, fallback: A): Effect.Effect<A, never, R>
  <A>(operation: string, fallback: A): <E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, never, R>
} = dual(
  3,
  <A, E, R>(effect: Effect.Effect<A, E, R>, operation: string, fallback: A): Effect.Effect<A, never, R> =>
    Effect.matchEffect(effect, {
      onSuccess: (value) => Effect.succeed(value),
      onFailure: (error) => reportBestEffort(operation, error).pipe(Effect.as(fallback)),
    }),
)
