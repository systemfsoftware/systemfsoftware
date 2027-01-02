import * as Cause from 'effect/Cause'
import * as Data from 'effect/Data'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as ErrorReporter from 'effect/ErrorReporter'
import type * as HttpApi from 'effect/http-api/HttpApi'
import * as HttpApiBuilder from 'effect/http-api/HttpApiBuilder'
import type * as HttpApiEndpoint from 'effect/http-api/HttpApiEndpoint'
import type * as HttpApiGroup from 'effect/http-api/HttpApiGroup'
import * as HttpRouter from 'effect/http/HttpRouter'
import * as HttpServer from 'effect/http/HttpServer'
import * as HttpServerResponse from 'effect/http/HttpServerResponse'
import * as Layer from 'effect/Layer'
import * as Logger from 'effect/Logger'
import * as ManagedRuntime from 'effect/ManagedRuntime'
import * as Record from 'effect/Record'
import * as Schema from 'effect/Schema'
import type * as Types from 'effect/Types'
import type { AnyPart, CommandIn, Domain, Happened, HappensIn, RefusalOf, SchemaOf, ServicesIn } from './Domain.js'
import * as Store from './Store.js'
import type { AnswerOf, Leftover, Named, Tagged, TagOf } from './TaggedData.js'

type Top<A = unknown> = A

const ProgramTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Program')

/** A whole program. Only `serve` starts it: it is no Effect and no Layer. */
export interface Program {
  readonly [ProgramTypeId]: Serving
}

interface Serving {
  readonly open: () => Served
}

/** A started program, in the form that a Worker, a Durable Object and a server of web requests take. */
export interface Served {
  readonly fetch: (request: Request) => Promise<Response>
  /** Runs every command that is due now. A Durable Object calls it from `alarm`, a server on a timer. */
  readonly deliver: () => Promise<void>
  readonly close: () => Promise<void>
}

const DoorTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Program/Door')

export interface Door<Asked, Reply, Failure, Tag> {
  readonly [DoorTypeId]: Types.Covariant<Tag>
  readonly asks: (request: Asked) => Store.Request<Tagged>
  readonly happened: (events: ReadonlyArray<never>) => Reply
  readonly refused: Readonly<Record<string, (refusal: never) => Failure>>
}

type RefusalsTo<D extends AnyPart, Tag> = RefusalOf<D, Tag>

type Replies<D extends AnyPart, Tag> = {
  readonly [R in TagOf<RefusalsTo<D, Tag>>]: (refusal: Named<RefusalsTo<D, Tag>, R>) => Top
}

type Refusing<D extends AnyPart, Tag, Refused> = [RefusalsTo<D, Tag>] extends [never] ? { readonly refused?: never }
  : {
    readonly refused:
      & Refused
      & Leftover<Exclude<keyof Refused, TagOf<RefusalsTo<D, Tag>>>, 'is not a refusal of this command'>
  }

export interface Opening<D extends AnyPart> {
  /** Says what a request asks, and what each answer replies. All of it is plain functions. */
  readonly to: <Command extends CommandIn<D>>(
    command: SchemaOf<Command>,
  ) => <Asked, Reply, Refused extends Replies<D, TagOf<Command>>>(
    door:
      & {
        readonly asks: (request: Asked) => Store.Request<Command>
        readonly happened: (events: ReadonlyArray<HappensIn<D>['event']>) => Reply
      }
      & Refusing<D, TagOf<Command>, Refused>,
  ) => Door<Asked, Reply, AnswerOf<Refused[keyof Refused]>, TagOf<Command>>
}

type EndpointsIn<Groups extends HttpApiGroup.Constraint, Group extends string> = HttpApiGroup.Endpoints<
  HttpApiGroup.WithIdentifier<Groups, Group>
>

type Doors<Groups extends HttpApiGroup.Constraint, Tag> = {
  readonly [Group in HttpApiGroup.Identifier<Groups>]: {
    readonly [
      E in EndpointsIn<Groups, Group> as HttpApiEndpoint.Identifier<E>
    ]: Door<HttpApiEndpoint.Request<E>, HttpApiEndpoint.Success<E>['Type'], HttpApiEndpoint.Error<E>['Type'], Tag>
  }
}

type OpenedTag<Table> = {
  readonly [Group in keyof Table]: {
    readonly [Name in keyof Table[Group]]: Table[Group][Name] extends
      { readonly [DoorTypeId]: Types.Covariant<infer Tag> } ? Tag
      : never
  }[keyof Table[Group]]
}[keyof Table]

type OnlyDomain<Given extends AnyPart> = Given extends { readonly reactionsTo: object } ? object
  : { readonly 'is a part and not a domain; give it to Domain.make': Given['name'] }

type Needed<D extends AnyPart, Groups extends HttpApiGroup.Constraint> =
  | Store.Store
  | ServicesIn<D>
  | HttpApiEndpoint.Middleware<HttpApiGroup.Endpoints<Groups>>

type Refused<Message extends string, What> = [What] extends [never] ? object : { readonly [Key in Message]: What }

type Fits<Needs, Gives> =
  & Refused<'no layer gives this service', Exclude<Needs, Gives>>
  & Refused<'nothing asks for this service; remove its layer', Exclude<Gives, Needs>>

export interface Shape<
  D extends AnyPart,
  Id extends string,
  Groups extends HttpApiGroup.Constraint,
  Gives,
  Fails,
> {
  /** One domain. Join several with `Domain.make`, which also says what each hears from the others. */
  readonly domain: D & OnlyDomain<D>
  readonly api: HttpApi.HttpApi<Id, Groups>
  readonly uses:
    & Layer.Layer<Gives, Fails>
    & Fits<Needed<NoInfer<D>, NoInfer<Groups>>, NoInfer<Gives>>
}

export interface Declared<D extends AnyPart, Groups extends HttpApiGroup.Constraint> {
  readonly doors: <Table extends Doors<Groups, TagOf<CommandIn<D>>>>(
    open: (
      opening: Opening<D>,
    ) => Table & Leftover<Exclude<TagOf<CommandIn<D>>, OpenedTag<Table>>, 'has no door; open one, or stop asking it'>,
  ) => Program
}

type ReflectedApi = HttpApi.HttpApi<string, HttpApiGroup.HttpApiGroup<string, HttpApiEndpoint.Top>>
type ReflectedDomain = Domain<
  Tagged,
  Tagged,
  Readonly<Record<string, Tagged>>,
  Happened<Tagged, Tagged>,
  Tagged,
  never
>
interface ReflectedShape {
  readonly domain: ReflectedDomain
  readonly api: ReflectedApi
  readonly uses: Layer.Layer<Store.Store, Tagged>
}
interface ReflectedDoor {
  readonly asks: (request: object) => Store.Request<Tagged>
  readonly happened: (events: ReadonlyArray<Tagged>) => object
  readonly refused?: Readonly<Record<string, (refusal: Tagged) => object>>
}
type ReflectedDoors = Readonly<Record<string, Readonly<Record<string, ReflectedDoor>>>>

class WorkFailed extends Data.TaggedError('@systemfsoftware/effect-machine/Program/WorkFailed')<{
  readonly work: string
  readonly cause: Tagged
}> {
  override readonly [ErrorReporter.severity] = 'Error' as const
  override message = `${this.work} failed`
  override readonly [ErrorReporter.attributes] = ErrorReporter.getAttributes(this.cause)
  override readonly [ErrorReporter.ignore] = ErrorReporter.isIgnored(this.cause)
}

const report = (failed: { readonly work: string; readonly cause: Tagged }) =>
  new WorkFailed(failed).pipe(Cause.fail, ErrorReporter.report)

// A refusal may have the same tag as a failure of the store, so those are told apart first.
const isOfStore = Schema.is(Schema.Union([Store.ReusedId, Store.Unavailable, Store.Unreadable]))

const statusOf = (failure: Tagged): number =>
  Schema.is(Store.ReusedId)(failure) ? 409 : Schema.is(Store.Unavailable)(failure) ? 503 : 500

const handlerWith = (domain: ReflectedDomain) => {
  const handle = Store.handle(domain)
  return ({ asks, happened, refused = {} }: ReflectedDoor) => (request: object) => {
    const asked = asks(request)
    return handle(asked).pipe(
      Effect.map(happened),
      Effect.catch((failure) =>
        !isOfStore(failure) && Object.hasOwn(refused, failure._tag) && refused[failure._tag] !== undefined
          ? Effect.fail(refused[failure._tag]?.(failure))
          : Effect.as(
            report({ work: `the command "${asked.command._tag}"`, cause: failure }),
            HttpServerResponse.empty({ status: statusOf(failure) }),
          )
      ),
    )
  }
}

// The reporter of a program that brings none, so that no failure is lost. Effect reports a declared reply at `Info`: a
// refusal is an answer, so it is not logged.
const logged = ErrorReporter.layer([
  ErrorReporter.make(({ cause, error, fiber, severity, timestamp }) => {
    if (severity === 'Info' && !Cause.hasDies(cause)) return
    const date = DateTime.toDateUtc(DateTime.makeUnsafe(Number(timestamp / 1_000_000n)))
    for (const logger of fiber.getRef(Logger.CurrentLoggers)) {
      logger.log({ message: [error.message], logLevel: 'Error', cause, fiber, date })
    }
  }),
])

type ReflectedHandlers = HttpApiBuilder.Handlers.FromGroup<HttpApiGroup.HttpApiGroup<string, HttpApiEndpoint.Top>>
type ReflectedAnswers = Readonly<Record<string, ReturnType<ReturnType<typeof handlerWith>>>>

// The types of `doors` already hold one answer for each endpoint, so none is missing here.
function answering(handlers: ReflectedHandlers, answers: ReflectedAnswers): HttpApiBuilder.Handlers<never>
function answering(
  handlers: { readonly handleAll: (answers: ReflectedAnswers) => object },
  answers: ReflectedAnswers,
): object {
  return handlers.handleAll(answers)
}

// A command that failed is already put off, so the ones after it still run. Without a store nothing can.
const deliverOne = (domain: ReflectedDomain) =>
  Store.deliver(domain).pipe(
    Effect.catchIf(
      (failure) => !Schema.is(Store.Unavailable)(failure),
      (failure) => Effect.as(report({ work: 'a delivery', cause: failure }), 'PutOff' as const),
    ),
  )

const servingWith = ({ api, domain, uses }: ReflectedShape, doors: ReflectedDoors): Serving => ({
  open: () => {
    const handler = handlerWith(domain)
    const groups = Object.entries(doors).map(([group, endpoints]) =>
      HttpApiBuilder.group(
        api,
        group,
        (handlers) => answering(handlers, Record.map(endpoints, handler)),
      )
    )
    const memoMap = Layer.makeMemoMapUnsafe()
    const given = Layer.merge(logged, uses)
    const runtime = ManagedRuntime.make(given, { memoMap })
    const routes = HttpApiBuilder.layer(api).pipe(
      Layer.provide(Layer.mergeAll(Layer.empty, ...groups)),
      Layer.provideMerge(given),
      Layer.provide(HttpServer.layerServices),
    )
    const { dispose, handler: fetch } = HttpRouter.toWebHandler(routes, { memoMap, disableLogger: true })
    const due = Effect.repeat(deliverOne(domain), { while: (done) => done !== 'Idle' })
    return {
      fetch: (request) => fetch(request),
      deliver: () => runtime.runPromise(Effect.asVoid(due)),
      close: () => Promise.all([dispose(), runtime.dispose()]).then(() => undefined),
    }
  },
})

/**
 * Puts a whole program together: a domain, the HTTP API in front of it, and the layers it asks for. It refuses a part that
 * is no domain, a service nothing asks for, one that is missing, a command without a door and work in a door.
 */
export function make<
  D extends AnyPart,
  Id extends string,
  Groups extends HttpApiGroup.Constraint,
  Gives,
  Fails,
>(shape: Shape<D, Id, Groups, Gives, Fails>): Declared<D, Groups>
export function make(shape: ReflectedShape): object {
  const to = () => (door: ReflectedDoor) => door
  return {
    doors: (open: (opening: { readonly to: typeof to }) => ReflectedDoors): Program => ({
      [ProgramTypeId]: servingWith(shape, open({ to })),
    }),
  }
}

/** Starts a program. Nothing of it runs before. */
export const serve = (program: Program): Served => program[ProgramTypeId].open()

export type {
  Doors,
  DoorTypeId,
  EndpointsIn,
  Fits,
  Needed,
  OnlyDomain,
  OpenedTag,
  ProgramTypeId,
  RefusalsTo,
  Refused,
  Refusing,
  Replies,
  Serving,
  Top,
}
