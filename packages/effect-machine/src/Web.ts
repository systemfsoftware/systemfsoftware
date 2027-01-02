import * as Effect from 'effect/Effect'
import type * as HttpApi from 'effect/http-api/HttpApi'
import * as HttpApiBuilder from 'effect/http-api/HttpApiBuilder'
import type * as HttpApiEndpoint from 'effect/http-api/HttpApiEndpoint'
import type * as HttpApiGroup from 'effect/http-api/HttpApiGroup'
import * as HttpRouter from 'effect/http/HttpRouter'
import * as HttpServer from 'effect/http/HttpServer'
import * as HttpServerResponse from 'effect/http/HttpServerResponse'
import * as Layer from 'effect/Layer'
import * as ManagedRuntime from 'effect/ManagedRuntime'
import * as Record from 'effect/Record'
import * as Schema from 'effect/Schema'
import type * as Types from 'effect/Types'
import type { AnyPart, CommandIn, HappensIn, RefusalOf, SchemaOf } from './Domain.js'
import { deliverDue, logged, report } from './internal/program.js'
import type { Assembled, ReflectedDomain } from './internal/program.js'
import { InsideTypeId } from './Program.js'
import type { Fits, Program, Whole } from './Program.js'
import * as Store from './Store.js'
import type { AnswerOf, Leftover, Named, Tagged, TagOf } from './TaggedData.js'

type Top<A = unknown> = A

const DoorTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Web/Door')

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

type ReflectedApi = HttpApi.HttpApi<string, HttpApiGroup.HttpApiGroup<string, HttpApiEndpoint.Top>>
interface ReflectedDoor {
  readonly asks: (request: object) => Store.Request<Tagged>
  readonly happened: (events: ReadonlyArray<Tagged>) => object
  readonly refused?: Readonly<Record<string, (refusal: Tagged) => object>>
}
type ReflectedDoors = Readonly<Record<string, Readonly<Record<string, ReflectedDoor>>>>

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

const routesOf = (
  { api, domain, doors }: {
    readonly api: ReflectedApi
    readonly domain: ReflectedDomain
    readonly doors: ReflectedDoors
  },
) => {
  const handler = handlerWith(domain)
  const groups = Object.entries(doors).map(([group, endpoints]) =>
    HttpApiBuilder.group(api, group, (handlers) => answering(handlers, Record.map(endpoints, handler)))
  )
  return HttpApiBuilder.layer(api).pipe(
    Layer.provide(Layer.mergeAll(Layer.empty, ...groups)),
    Layer.provide(HttpServer.layerServices),
  )
}

type HasDomain<D> = [D] extends [never] ? { readonly 'this program has no domain that a door could send to': never }
  : object

type Needed<Needs, Groups extends HttpApiGroup.Constraint> =
  | Needs
  | HttpServer.HttpServer
  | HttpApiEndpoint.Middleware<HttpApiGroup.Endpoints<Groups>>

/**
 * Opens a program to the web. The API stays Effect's; a door says which command a request is, and what each event and
 * refusal replies. An endpoint without a door and a command without one are refused, and so is work in a door.
 */
export function open<
  D extends AnyPart,
  Unopened,
  Needs,
  Running,
  Id extends string,
  Groups extends HttpApiGroup.Constraint,
>(
  options: {
    readonly program: Program<D, Unopened, Needs, Running> & HasDomain<NoInfer<D>>
    readonly api: HttpApi.HttpApi<Id, Groups>
  },
): <Table extends Doors<Groups, TagOf<CommandIn<D>>>>(
  doors: (
    opening: Opening<D>,
  ) => Table & Whole<Exclude<Unopened, OpenedTag<Table>>>,
) => Program<D, never, Needed<Needs, Groups>, Running>
export function open({ api, program }: {
  readonly program: { readonly [InsideTypeId]: Assembled }
  readonly api: ReflectedApi
}): object {
  const { [InsideTypeId]: assembled } = program
  const to = () => (door: ReflectedDoor) => door
  return (doors: (opening: { readonly to: typeof to }) => ReflectedDoors): object => {
    if (assembled.domain === undefined) return program
    const routes = routesOf({ api, domain: assembled.domain, doors: doors({ to }) })
    const listening = HttpRouter.serve(routes, { disableLogger: true })
    const opened: Assembled = { ...assembled, web: { routes, listening } }
    return { [InsideTypeId]: opened }
  }
}

/** A started program, in the form that a Worker, a Durable Object and a server of web requests take. */
export interface Served {
  readonly fetch: (request: Request) => Promise<Response>
  /** Runs every command that is due now. A Durable Object calls it from `alarm`, a Worker on a schedule. */
  readonly deliver: () => Promise<void>
  readonly close: () => Promise<void>
}

type Still<Running> = Leftover<
  Running & string,
  'keeps running, and this host stops between requests; use Program.layer'
>

/** Starts a program for a host that hands it web requests. It listens on nothing itself, so it asks for no server. */
export function serve<D extends AnyPart, Unopened, Needs, Running, Gives, Fails>(
  options: {
    readonly program: Program<D, Unopened, Needs, Running> & Whole<NoInfer<Unopened>> & Still<NoInfer<Running>>
    readonly uses: Layer.Layer<Gives, Fails> & Fits<Exclude<Needs, HttpServer.HttpServer>, NoInfer<Gives>>
  },
): Served
export function serve({ program, uses }: {
  readonly program: { readonly [InsideTypeId]: Assembled }
  readonly uses: Layer.Layer<Store.Store, Tagged>
}): Served {
  const { domain, web } = program[InsideTypeId]
  const memoMap = Layer.makeMemoMapUnsafe()
  const given = Layer.merge(logged, uses)
  const runtime = ManagedRuntime.make(given, { memoMap })
  const routes = Layer.provideMerge(web?.routes ?? Layer.empty, given)
  const { dispose, handler: fetch } = HttpRouter.toWebHandler(routes, { memoMap, disableLogger: true })
  return {
    fetch: (request) => fetch(request),
    deliver: () => runtime.runPromise(deliverDue(domain)),
    close: () => Promise.all([dispose(), runtime.dispose()]).then(() => undefined),
  }
}

export type { Doors, DoorTypeId, EndpointsIn, HasDomain, Needed, OpenedTag, RefusalsTo, Refusing, Replies, Still, Top }
