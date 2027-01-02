# @systemfsoftware/effect-machine

Write the business part of an [Effect](https://effect.website) program as types and pure functions. States, steps, events and refusals are declared once; what you forget does not compile.

```bash
pnpm add @systemfsoftware/effect-machine@beta 'effect@^4'
```

Needs `effect` 4 and Node 24.11 or later. `Machine.record`, `Process`, `Domain`, `Store` and `Program` come with the releases after `1.0.0-beta.4`.

> [!NOTE]
> `Store` and `Program` are young. Their names and shapes may still change before `1.0.0`.

## The parts

| Part       | Use it for                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `Process`  | work that goes through typed stages, with the outside facts gathered apart from the steps           |
| `Together` | one command that changes several records, all of them or none                                       |
| `Domain`   | records and processes joined, with what each event and each refusal causes                          |
| `Store`    | saving what a domain decides, and delivering the commands its events cause                          |
| `Program`  | a whole program: a domain, the HTTP API in front of it, and the layers it needs                     |
| `Check`    | playing many sequences of commands in a test, and showing the shortest one that breaks a rule       |
| `Workflow` | one pure decision: decoded data in, one of a closed set of outcomes or a typed error out            |
| `Machine`  | a thing with states: saved between commands, or running and waiting on work, a signal or a deadline |
| `Failure`  | passing a failure on with its cause, reporting lost optional work, and marking your own bugs        |

## How to think about them

- **Start with the business.** Name its states, commands, events and refusals as schemas. A rule on a value is a check on its schema, and a state or stage that breaks it is refused when it is entered.
- **Keep decisions pure.** A rule gets plain data and returns plain data. It is tested by calling it, with no mock and no clock: the time is one of its inputs.
- **Keep input and output at the edge.** A process gathers outside facts in one place, and its steps only see the result. Change where a fact comes from without touching a step.
- **Everything is a plugin.** These parts name no database, queue or cloud. Choose those yourself and replace them when you like. There is no registry to join: each part is an ordinary value with a typed contract.
- **Join parts into bigger ones.** Two processes make a process, and a finished domain is a part of a bigger domain.
- **One state machine.** Every `Machine` runs on [XState](https://stately.ai/docs) 6, which is bundled: XState holds the states, refuses and moves. `Machine` adds the types that refuse a forgotten answer.
- **Take only what you need.** A program that only reads, decides and writes needs no machine; a plain Effect that calls a `Workflow` is enough.

## A thing with states

`Machine.record` declares what a thing can be, and its answer to every command in every state. A state is a tagged schema, and its rules are checks on that schema. The record is saved between commands, and nothing keeps running; for a program that waits while it runs, use `Machine.make`.

```typescript
const Empty = Machine.state(Schema.TaggedStruct('Empty', {}))
const Filling = Machine.state(Schema.TaggedStruct('Filling', { litres: Litres }))
const Sealed = Machine.state(Schema.TaggedStruct('Sealed', {}))

const tankSealed = () => TankSealed.make({})

const tank = Machine.record({
  name: 'Tank',
  key: ({ tankId }) => tankId,
  states: [Empty, Filling, Sealed],
  initial: Empty,
  commands: [Pour, Seal],
  events: [Poured, WasSealed],
  errors: { Pour: [TankSealed], Seal: [TankSealed] },
}).answers({
  Empty: {
    Pour: Machine.to(Filling)((_, { litres }) => Filling.enter({ litres }, [Poured.make({ litres })])),
    Seal: () => Machine.stay(),
  },
  Filling: {
    Pour: Machine.to(Filling)((filling, { litres }) =>
      Filling.enter({ litres: filling.litres + litres }, [Poured.make({ litres })])
    ),
    Seal: Machine.to(Sealed)(() => Sealed.enter({}, [WasSealed.make({})])),
  },
  Sealed: { Pour: tankSealed, Seal: tankSealed },
})

const answer = tank.decide(tank.initial, Pour.make({ tankId: 'north', litres: 4 }), { now })
```

- **`key`** reads from a command which tank it is for.
- **`errors`** says, for each command, everything that can go wrong with it. A command that is left out never refuses.
- **An answer** receives only its own state's data, the command and `{ now }`, the time of the decision. It refuses with an error, stays, or enters the next state together with its events. Take a day or a deadline from `now` and not from the command: a caller can send any day it likes.
- **`Machine.to`** names the states an answer may lead to. An answer without it can only stay or refuse.
- **`decide`** is pure and returns a `Result`: the next state with its events, or a refusal that this command can give, or `Machine.IllegalState`. **`restore`** reads a stored state back, and refuses one that is not legal.

These do not compile:

- a state with no answers, or a command left unanswered in one state;
- an answer that reads data its state does not hold;
- an answer that enters a state it does not name, or names one that it never enters;
- an undeclared event, or an error that the command does not declare;
- a declared event that never happens, or an error that no answer to its command gives, and the message names it: dropping the sealed check from `Pour` is refused even while `Seal` still has one;
- a first state that already holds data;
- a state whose tag has a dot or starts with `#`, because XState reads that as a path;
- a state value written by hand instead of entered.

A next state that breaks its schema is refused as `Machine.IllegalState` and never returned. `enter` takes every field of the state; it applies no schema defaults. `record` throws for a declaration that can never work: two states, commands, events or errors with one tag, or a first state that breaks its own schema.

## A whole process

`Process` declares a business process as typed stages. A stage is a tagged schema, and what it needs from outside is a schema too.

```typescript
const Weighed = Process.stage(Schema.TaggedStruct('Weighed', { grams: Grams }))
const Stamped = Process.stage(Schema.TaggedStruct('Stamped', { grams: Grams, postage: Cents }))
  .needs(Schema.Struct({ centsPerGram: Cents }))

const send = Process.make({
  name: 'Send',
  command: Send,
  stages: [Weighed, Stamped],
  events: [WasStamped],
  errors: [Weightless],
})
  .steps({
    Weighed: ({ grams }) => grams === 0 ? Result.fail(Weightless.make({})) : Result.succeed({ grams }),
    Stamped: ({ grams }, { centsPerGram }) => Result.succeed({ grams, postage: grams * centsPerGram }),
  })
  .emits(({ postage }) => [WasStamped.make({ postage })])
  .gather({ Stamped: () => Effect.flatMap(Rates, ({ today }) => today) })

const sendAndDeliver = send.andThen(deliver)
```

A step is pure. It gets the stage before it and the facts its own stage needs, and answers with that stage's data. `gather` is the only part that does I/O, so it can live in another file and change without touching a step. `run` answers with the last stage and the events, and fails with a declared error, one that a gathering names, or `Process.IllegalStage`.

Two processes join when the last stage of one is the command of the next. The result is a process again.

These do not compile:

- a skipped stage, or a step that takes an earlier stage;
- a step that returns an Effect;
- a stage value written by hand;
- a needed fact that nobody gathers, or that its step ignores;
- an undeclared event, or a step that fails with an undeclared error;
- a declared event or error that never happens, and the error names it.

The last check reads the type of an answer. Let TypeScript infer it: a return type written wider than the answer hides an event that never happens.

Data that breaks its stage's schema is refused as `Process.IllegalStage`, and so is a gathered fact that breaks its own schema.

## A whole domain

`Domain` joins records and processes into one bounded context, and says what each event causes.

```typescript
const sales = Domain.make({ name: 'Sales', asks: [Pay], parts: [invoice, pack] }).when(({ send }) => ({
  WasPaid: ({ cents }) => [
    send({
      command: Pack.make({ cents }),
      refused: { TooHeavy: () => [send({ command: Refund.make({}), refused: { NotPaid: () => [] } })] },
    }),
  ],
  WasPacked: Domain.publish,
  WasRefunded: Domain.publish,
}))

const company = Domain.make({ name: 'Company', asks: [Pay], parts: [sales, mail] }).when(({ send }) => ({
  WasPacked: () => [send({ command: Remind.make({}), after: Duration.hours(24) })],
  WasRefunded: () => [],
  WasReminded: Domain.publish,
}))
```

`asks` are the commands that may come from outside: from people, or from a bigger domain. Every other command, such as `Refund` here, runs only when an event sends it, and `Store.handle` does not accept it.

Every event has one entry: the commands it causes, or `Domain.publish` when other domains may hear it. A sent command names its answer to every refusal it can get. A failure that is not a declared error, such as a database that is down, is not a refusal and is not asked for here.

A finished domain is a part like any other. Domains join into a bigger one, which hears only what they publish. `make` throws when two parts have the same name, accept the same command or show an event of the same name.

`Domain` decides what follows and does nothing itself. `reactionsTo({ command, event })` takes a command with an event it caused and returns the reactions: each has the `command` to send, how long to wait in `after`, and `refused(refusal)` for what follows when it is refused. `refused` throws for a refusal that the command cannot give. `Store` sends them, or a runtime of your choice. An event goes only to the domain whose command caused it and to the ones around it that may hear it, so two domains can each keep a private event of the same name.

These do not compile:

- an event that nobody answers, or an answer to an event that never happens;
- a sent command with a refusal that nobody answers;
- a command that belongs to another domain;
- a command that nobody sends: a forgotten refund or deadline is `"Refund is sent by nobody; send it, or add it to asks"`;
- an outer domain that answers an event an inner one did not publish.

## Several records, one decision

Sometimes one command changes two records, and either both change or neither does: a customer registers and claims a username. Give each record a role, and each role the command it gets:

```typescript
const registration = Together.make({
  name: 'Registration',
  command: Register,
  of: { customer, claim: username },
  always: {
    TheNameGoesToWhoRegistered: ({ after, command }) =>
      Predicate.isTagged(after.claim, 'Held') && after.claim.by === command.customerId,
  },
}).sends(({ customerId, name }) => ({
  customer: Enroll.make({ customerId, name }),
  claim: Claim.make({ name, customerId }),
}))

const people = Domain.make({ name: 'People', asks: [Register], parts: [customer, username, registration] })
```

- **Each record still decides for itself.** One refusal refuses the whole command, and nothing is saved.
- **A forgotten record does not compile.** Neither does a domain that leaves out a record that is decided over, and `Domain.make` refuses a copy of it.
- **`always` is optional.** Its rules see all records before and after. A broken rule fails by name, and nothing is saved.
- **Two roles may use one kind of record**, such as the old name and the new one. When they turn out to be one record, they are decided in turn.

All records are saved in one store. For a change that spans two databases, send commands from one event to the next.

## Saving and delivering

`Store` runs a domain: it saves what a command changes, and delivers the commands that its events cause.

```typescript
const handle = Store.handle(sales)
const deliver = Store.deliver(sales)

const program = Effect.gen(function*() {
  const events = yield* handle({ id: 'payment-81', command: Pay.make({ invoiceId: 'a7', cents: 900 }) })
  yield* deliver
  return events
}).pipe(Effect.provide(MemoryStore.layer))
```

One save holds the new state, the answer, and every command the events cause. Either all of it is kept or none of it, so a crash leaves nothing half done.

- **Give each command its own id.** The same command with the same id gets its first answer back and changes nothing. Another command with that id fails as `Store.ReusedId`.
- **Two writers cannot overwrite each other.** A save decided on a state that changed since is thrown away, and the command is decided again on the new one.
- **`deliver` runs one waiting command** and answers `Delivered`, `Idle` or `SetAside`. Call it in a loop, from as many workers as you like.
- **A failing command holds up only itself.** It is tried again after 1 minute, then 2, then 4, at most a day apart. After ten tries it is set aside: `Store.aside` lists those, and `Store.retry(id)` makes one due again.
- **Outside work can happen twice.** What a `gather` does, such as charging a card, runs before the save. When a worker crashes in between, the next try does it again, so give the other side an id that it can recognise.

### Choose where it is saved

The domain does not change; only the layer does.

| Layer                                   | Saves in                                 | Needs                                                     |
| --------------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
| `MemoryStore.layer`                     | memory, for tests                        | nothing                                                   |
| `PostgresStore.layer`                   | three Postgres tables                    | the `SqlClient` of `effect/sql`, from any Postgres driver |
| `DurableObjectStore.layer(ctx.storage)` | the SQLite storage of one Durable Object | nothing                                                   |

**Postgres.** Run `PostgresStore.setUp` once to make the tables, or copy `PostgresStore.tables` into your own migrations. Only commands for the same record, or with the same id, wait for each other.

**Durable Object.** The store makes its own tables and sets the alarm of the object to the time the next command is due. So the alarm runs one delivery, and the next one sets the alarm again. A delivery that fails is already planned again: log the failure and let the alarm end normally.

```typescript
class Sales extends DurableObject {
  alarm() {
    return Effect.runPromise(
      Store.deliver(sales).pipe(
        Effect.catchCause((cause) => Effect.logError('a delivery failed', cause)),
        Effect.provide(DurableObjectStore.layer(this.ctx.storage)),
      ),
    )
  }
}
```

**Something else.** `Store.Store` is the port: six calls with plain data.

What one save may change is a rule of its own, written in [Bend](https://github.com/systemfsoftware/bend), a language whose compiler checks proofs. [`LAWS.bend`](src/save-rule/LAWS.bend) says what is proved for every number of workers and every order of saves: a waiting command is never lost, and none is answered twice or waits after its answer. The compiled rule is the code that all three stores run. The proof covers that rule. It does not cover the code around it, which has to read and write the rows in one transaction.

## A whole program

`Program` is the place where everything comes together. It names no server and no database, so the same program runs in every place. It has one domain, machines that run for as long as it does, or both.

### A process

Measure a fridge, warn when it is too warm, rest, and begin again. This is [`examples/keep-cool.ts`](https://github.com/systemfsoftware/systemfsoftware/blob/main/packages/effect-machine/examples/keep-cool.ts), which runs as it is.

```typescript
const keepCool = Program.make({
  runs: { watch: Program.run({ machine: watch, input: { fridge: 'kitchen' } }) },
})

NodeRuntime.runMain(Layer.launch(Program.layer({ program: keepCool, uses })))
```

`watch` is a machine with `outcomes: []`, so it never ends. Its pause is a state that waits, its time limits belong to its states, and it reaches the outside only through `Machine.Service`. There is no loop of your own.

`Program.layer({ program, uses })` is a Layer that asks for nothing more. Start it with `Layer.launch` and `runMain` of Bun or Node. While it lives it

- runs every machine in `runs`. One that stops by a bug is reported and starts again after a second, then two, up to a minute. The others keep running;
- runs the commands of the domain that are due, each second;
- listens, when the program has doors, on the `HttpServer` in `uses`, such as `BunHttpServer.layerServer({ port })`.

When the process gets `SIGTERM`, all of it stops and every layer is closed.

### Doors on the web

```typescript
const program = Web.open({ program: Program.make({ domain: sales }), api })(({ to }) => ({
  invoices: {
    pay: to(Pay)({
      asks: ({ payload }) => ({ id: payload.id, command: Pay.make({ cents: payload.cents }) }),
      happened: (events) => ({ paid: events.length > 0 }),
      refused: { AlreadyPaid: (refusal) => refusal },
    }),
  },
}))

const { close, deliver, fetch } = Web.serve({ program, uses: MemoryStore.layer })
```

A door says which command a request is, and what each answer replies. It is made of plain functions, so there is no place in it for a query, a charge or a rule that needs one. The API itself stays Effect's `HttpApi`: paths, payloads, status codes, middleware, documentation and clients.

`Web.serve` is for a host that hands over requests, such as a Worker or a Durable Object. It gives `fetch`, `deliver`, which runs every command that is due, and `close`. A Durable Object calls `deliver` from `alarm`. Pass the same program to `Program.layer` to run it as a process.

An id that is used again for another command gets status 409, a store that is down 503, and any other failure 500. Those failures go to the `ErrorReporter` in `uses` with severity `Error`, or to the log when there is none. A refusal is an answer: a reporter sees it as `Info`, and the log does not show it.

### What does not compile

- a loop, a handler or any other Effect of your own in place of a domain or a machine;
- a program that does nothing, and a record or process that is in no domain;
- a machine in `runs` that can end, or that waits for a signal nobody sends;
- starting a program with a command that no door sends: `"Refund has no door; open one, or stop asking it"`;
- an endpoint without a door, and a door that leaves out a refusal, sends another command, or returns an Effect;
- `Web.serve` for a program with machines that keep running, because its host stops between requests;
- a layer that is missing, and a layer that nothing asks for.

Three things are not refused yet. A file that never goes through `Program` can still start an Effect of its own. A layer in `uses` can start work in the background. And every door sends a command: reading something without changing it needs its own way in, which is not here yet.

## Checking a domain

`Check.run` plays thousands of sequences of commands on the real code, in a test. You say what must always hold; it answers with the shortest sequence it found that breaks it.

```typescript
const checked = Check.run({
  domain: shop,
  draw: (schema) => Arbitrary.sampleEffect(Arbitrary.schema(schema), { count: 50 }),
  always: {
    LargeSumsNeedAManager: ({ events }) =>
      events.every((event) => event._tag !== 'WasPaidOut' || event.cents <= 50_000),
  },
  atRest: {
    EveryPaymentHasASlip: ({ records, steps }) =>
      steps.flatMap(({ events }) => events).every((event) =>
        event._tag !== 'WasPaidOut' || records.get(slip, event.slip)._tag === 'Printed'
      ),
  },
})
```

A failure reads as a story:

```text
LargeSumsNeedAManager: does not hold after PayOut
  1. ask {"_tag":"OpenTill","till":"c"}
  2. ask {"_tag":"PayIn","till":"c","cents":154234}
  3. ask {"_tag":"PayOut","till":"c","slip":"1w61uFT","cents":50001}
  seed "check"
```

- **The commands it sends** are the `asks` of the domain. The others run only when an event causes them.
- **`always`** is asked after every save. **`atRest`** is asked once everything has been delivered and a week has passed.
- **`draw`** makes values of a schema. Your test passes it, because this library ships no generator.
- **`sends`** tells a rule which commands a step causes and when each is `due`, so a deadline that is an hour off breaks a rule.
- **`examples`** are commands it starts from and changes bit by bit, for a command that is hard to draw by chance.
- **What a process hears from outside changes too.** Half the time a stage gets another answer that its `needs` schema allows instead of the one your test gives, so a pretend service cannot hide a bug. `heard(stage)` tells a rule what that stage was told. When two answers can never come together, say so in the schema.
- **Without any rule** it already fails when the code throws, when a state does not fit its schema, when commands never stop causing commands, and when an event or refusal you declared never happens (`NeverHappened`).

It also does what goes wrong in production: a worker stops just before or just after a save, another command for the same record gets in first, deliveries come out of order, and time moves on, to the next deadline or by an hour or a day. For every number in a command it looks for the exact point where the answer changes, and plays both sides of it.

Pass `store` to play the rarest sequences again on a real one, such as `PostgresStore.layer`. The search itself runs in memory.

**This is a search, not a proof.** Passing means that no sequence it played broke a rule, and `Check.Report` says how many it played. It does not send the same command twice with one id; that rule is the store's, and its save rule is proved.

## Decisions

`Workflow.make({ name, command, decision, error, decide })` returns a decision. `name` is required and names the operation's recorded attributes. The workflow's `.decide(command)` stays pure and synchronous, does no I/O and returns a `Result` for tests and library internals. In an Effect program, call `yield* Workflow.decide(workflow, command)` instead: it runs the same decision, keeps its success and error types with no service requirement, and records it on the operation's span. A `Machine.work` `decide: { workflow, command }` uses the same recording path.

A command is a schema class with fields; a struct or a union is refused. A command, outcome or error class may declare labelled fields by mapping each field name to the attribute key it records:

```typescript
class ReserveCommand extends Schema.TaggedClass<ReserveCommand, { readonly brand: unique symbol }>()(
  'ReserveCommand',
  { sku: Schema.String, quantity: Schema.Int },
) {
  static readonly [Workflow.InstrumentationBrand] = {
    sku: 'app.inventory.sku',
    quantity: 'app.inventory.quantity',
  } as const
}
```

A label that names no field of its command, outcome or error schema fails to compile, and the error says to add the field to the schema or remove the label. A command's attribute keys must be lowercase and dot-separated, such as `app.inventory.sku`. A class without labels needs no `InstrumentationBrand` declaration.

A list answer records no labelled fields, so `Workflow.make` refuses a `decision` list whose event classes declare them: move the label to the command, or return one summary variant. The compiler refuses it where the list schema's type shows the event classes. Where a wider type hides them, `Workflow.make` throws the same message when it runs. The same class keeps its labels in a decision that answers with one variant.

Labels come from the schemas a workflow is declared with, never from the returned value. `make` reads every class in `decision` and `error`, and an outcome records the labels of the class that shares its `_tag`, so a copy of an instance keeps them. `make` throws for a class it cannot read, labelled or not (a schema made with `Schema.declare`, a class behind `Schema.suspend`, or one rebuilt by `.annotate` or `.check`), and for two classes that share a `_tag` in one schema. Put the class itself in the schema. `Schema.Never` holds no class and is always accepted.

A decision's outcomes are tagged classes. An exclusive choice with `Schema.Never` as its error requires both outcomes to carry fields of their own:

```typescript
class Reserved
  extends Schema.TaggedClass<Reserved, { readonly brand: unique symbol }>()('Reserved', { quantity: Schema.Int })
{}
class Backordered
  extends Schema.TaggedClass<Backordered, { readonly brand: unique symbol }>()('Backordered', { short: Schema.Int })
{}

class ReserveStock extends Schema.TaggedClass<ReserveStock, { readonly brand: unique symbol }>()('ReserveStock', {
  requested: Schema.Int,
  onHand: Schema.Int,
}) {
  static readonly [Workflow.InstrumentationBrand] = { requested: 'app.inventory.requested' } as const
}

const reserveStock = Workflow.make({
  name: 'inventory.reserve_stock',
  command: ReserveStock,
  decision: Schema.Union([Reserved, Backordered]),
  error: Schema.Never,
  decide: ({ requested, onHand }) =>
    Match.value(requested <= onHand).pipe(
      Match.when(true, () => Result.succeed(Reserved.make({ quantity: requested }))),
      Match.when(false, () => Result.succeed(Backordered.make({ short: requested - onHand }))),
      Match.exhaustive,
    ),
})
```

`decision` can also be a `Schema.Array` of tagged events. The compiler refuses a decision that breaks these rules, and the error names the fix:

| You wrote                                                        | The error names           |
| ---------------------------------------------------------------- | ------------------------- |
| a `decision` of `Schema.Boolean`, or an outcome without a `_tag` | `UntaggedDecision`        |
| one outcome and `error: Schema.Never`                            | `SingleVariantDecision`   |
| two empty outcomes and `error: Schema.Never`                     | `TwoEmptyOutcomes`        |
| two outcomes with one empty and `error: Schema.Never`            | `OneEmptyOutcome`         |
| an outcome that is a `Schema.TaggedError`                        | `ErrorClassDecision`      |
| an error without a `_tag`                                        | `UntaggedError`           |
| a `decision` of `Schema.Never`                                   | `UninhabitedDecision`     |
| a `Workflow.InstrumentationBrand` label not on its schema        | the missing field and fix |
| a labelled event class in a list `decision`                      | the field and the fix     |

## A machine

Charge an order once, and give up after a minute. This is [`examples/pay-order.ts`](https://github.com/systemfsoftware/systemfsoftware/blob/main/packages/effect-machine/examples/pay-order.ts).

```typescript
import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { Duration, Effect, Match, Result, Schema, Stream } from 'effect'

const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { reason: Schema.Literals(['declined', 'late', 'unreadable']) })

const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
const Declined = Schema.TaggedStruct('Declined', {})
const ChargeAnswer = Schema.Union([Charged, Declined])

class ChargeAccepted extends Schema.TaggedClass<ChargeAccepted, { readonly brand: unique symbol }>()('ChargeAccepted', {
  receipt: Schema.String,
}) {}

class ChargeDeclined
  extends Schema.TaggedError<ChargeDeclined, { readonly brand: unique symbol }>()('ChargeDeclined', {})
{}

class JudgeCharge extends Schema.TaggedClass<JudgeCharge, { readonly brand: unique symbol }>()('JudgeCharge', {
  answer: ChargeAnswer,
}) {}

const chargeDecision = Workflow.make({
  name: 'payments.charge',
  command: JudgeCharge,
  decision: ChargeAccepted,
  error: ChargeDeclined,
  decide: ({ answer }) =>
    Match.value(answer).pipe(
      Match.tag('Charged', ({ receipt }) => Result.succeed(ChargeAccepted.make({ receipt }))),
      Match.tag('Declined', () => Result.fail(ChargeDeclined.make({}))),
      Match.exhaustive,
    ),
})

class Payments extends Machine.Service<Payments, {
  readonly charge: (order: string) => Effect.Effect<typeof ChargeAnswer.Type, never>
}>()('shop/Payments') {}

const ChargingLive = Payments.layer({
  charge: (order) => Effect.succeed(Charged.make({ receipt: `receipt-${order}` })),
})

const payOrderMachine = Machine.make({
  outcomes: [Paid, Unpaid],
  start: ({ order }: { readonly order: string }) => Charging.make({ order }),
  states: {
    Charging: Machine.work(Charging, {
      run: ({ order }) => Payments.calls.charge(order),
      answer: ChargeAnswer,
      within: () => Duration.seconds(60),
      decide: {
        workflow: chargeDecision,
        command: (_state, answer) => JudgeCharge.make({ answer }),
      },
      on: {
        ChargeAccepted: (_state, decision) => Paid.make({ receipt: decision.receipt }),
        ChargeDeclined: () => Unpaid.make({ reason: 'declined' }),
        Undecodable: () => Unpaid.make({ reason: 'unreadable' }),
        TimedOut: () => Unpaid.make({ reason: 'late' }),
      },
    }),
  },
})

export const payOrder = (order: string) =>
  Machine.run(payOrderMachine, {
    input: { order },
    signals: Stream.empty,
    layer: ChargingLive,
  })
```

A service method is an opaque call that only the library executes. Declare the service with `Machine.Service`, call `Self.calls.method(args)` in `run`, give the implementation through `.layer(live)`, and pass that layer to `Machine.run`. The layer holds a sealed value with no callable members, so a service value taken from the layer cannot be called by outside code. Live implementations can be object literals whose methods use `this`, or class instances with prototype methods.

### `Machine.work`

`Machine.work(StateSchema, { run, answer, within, decide, on })` declares a state that does outside work:

- `run(state)` returns one `Machine.Service` call, such as `Payments.calls.charge(order)`. It is a `Call`, not an Effect: it cannot be yielded, piped, provided or run outside a machine. A run whose branches call two different services is refused: one state calls one service; to choose between two, use two states.
- `answer` is the schema the library decodes the call's answer with. If it does not decode, the state sees an `Undecodable` fact with the decode message instead of an answer.
- `within(state)` is the state's required deadline, as a `Duration.Input`. It must be finite; a non-finite deadline fails the run with a message naming the state. Zero or a negative duration means already expired.
- `decide` is required. Its `workflow` is a `Workflow` made by this package, and its `command(state, answer)` maps the decoded answer to that workflow's command. The machine runs the workflow decision itself.
- `on` is a record with one handler per case. Each handler receives the current state and the decision or fact, and returns the next state or outcome. The cases are every decision tag, every decision error tag, every failure tag from `run`, `Undecodable`, and `TimedOut`. The answer's own tags are not handler keys.

A handler that returns something other than a declared state or outcome is refused by the compiler.

### `Machine.wait`

`Machine.wait(StateSchema, { signals, within, on })` declares a state that waits for one of `signals` or its deadline:

- `signals` is the array of tagged signal schemas the state accepts.
- `within(state)` is the required deadline. It must be finite; a non-finite deadline fails the run with a message naming the state. Zero or a negative duration means already expired.
- `on` has one handler for every signal tag and one for `TimedOut`. The `TimedOut` fact carries `at`, the epoch millisecond when the deadline passed.

The `signals` stream passed to `Machine.run` feeds the waiting states. A signal sent while no state is waiting for it is dropped. If two signals are sent together, the first is handled and the second is dropped, because the machine has already left the waiting state. No buffer is kept.

### `Machine.make` and `Machine.run`

`Machine.make({ outcomes, start, states })` builds a complete machine:

- `outcomes` lists every outcome schema. Leave it empty for a machine that never ends, such as one in `Program.make({ runs })`;
- `start(input)` returns the first state, or an outcome, which ends the run at once;
- `states` maps each state's tag to its `Machine.work` or `Machine.wait` declaration.

A state may transition to itself; it exits and enters again, so its work runs again with the new state value and its deadline restarts. The compiler requires every transition target to be a declared state or outcome, every state key to match its schema's tag, and every handler case to be present. `Machine.run` accepts only the result of `Machine.make`.

```typescript
Machine.run(machine, {
  input,
  signals,
  layer,
})
```

`Machine.run` returns an `Effect.Effect<Outcome, never, never>`: the layer supplies every service the machine needs, and the signal stream must require none, so no requirement or error is left. The layer is checked in the type: it must name its services, and a missing service is reported in the compiler error.

## What neither the compiler nor lint refuses

- whether a service method's implementation behaves as its type promises;
- whether a deadline is long enough for the work it bounds;
- whether a handler picks the right next state for a fact, only that it picks one;
- whether side effects in `start`, `within` or a handler are harmless when the program repeats them;
- whether a signal source sends the expected signal, or sends it at the right time;
- `@ts-expect-error` and lint-disable comments can silence the compiler or the linter;
- `Reflect.get(globalThis, 'fetch')` reaches the global fetch without naming it directly;
- an HTTP client whose name is not `fetch` is not refused;
- a command function can leave out part of the answer it receives;
- an implementation inside a layer can still start a detached fork that outlives the state's deadline;
- two services declared with the same id and the same method shape cannot be told apart by type, so a layer for one satisfies the other and runs its implementation;
- the implementation given to `X.layer` is ordinary code, so a program that keeps it in a variable can call it directly;
- work that cannot be interrupted keeps `Machine.run` open after its deadline, and its late answer is dropped.

## Failures

`Failure` keeps failures in the type:

- `Failure.wrap` puts a port's failure, with its cause, into the port's own error.
- `Failure.bestEffort('step')` reports work that may be lost at `Warn` and goes on.
- `Failure.die` takes only a declared `Failure.Defect`, for a broken promise of your own code.

## Tracing

`Workflow.decide` opens no span. It records on the span the calling operation already has: the one an `Effect.fn('<operation>')` opened for a plain operation, or the current work span of `Machine.run` for a machine. Services called before and after the decision own the read and write spans.

In an operation span, the decision's records are:

- `workflow.<name>.command_tag`: the command's string `_tag`, when it has one;
- `workflow.<name>.member_tags`: the command's non-`_tag` fields that carry a string `_tag`;
- `workflow.<name>.outcome`: the success or failure value's `_tag`, or `list:<length>` for a list answer, such as `list:0` or `list:2`;
- `workflow.<name>.result_class`: `success` or `failure`;
- on the first run only, each labelled field under the exact attribute key its class declares in `[Workflow.InstrumentationBrand]`, for the command and for the returned decision or refusal. A decision or refusal takes the labels of the declared class that shares its `_tag`.

No `workflow.<name>.name`, `workflow.<name>.declared`, `app.<name>.decision` or `app.<name>.failure` attribute is recorded. A labelled value appears only under its declared key.

To find the three phases in a trace, open the operation span for the decision's attributes, then look at its child spans: read spans run before the decision and write spans run after it. The decision itself adds no child span. A parent span created by plain Effect code around the operation is not changed.

Repeated calls to the same decision name in one operation are kept apart in order: the first uses the bare `workflow.<name>.*` keys, the second uses `workflow.<name>.2.*`, and so on through `workflow.<name>.8.*`. Only the first run writes labelled fields, so the labels on a span and the bare `workflow.<name>.*` keys describe the same run; label keys are never numbered. A decision name records at most eight runs per span; later runs are counted in `workflow.<name>.omitted` and add no individual keys. Decisions with different names keep their own keys.

## The module check

The package also carries a build-time check that each file is one module. It needs `oxc-parser` as a development dependency, and a program that never imports it is not affected.

```typescript
import { moduleCheck } from '@systemfsoftware/effect-machine/module-check/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({ plugins: [moduleCheck()] })
```

The same check is a command, `module-check --project .`, and a function, `checkPackage` from `@systemfsoftware/effect-machine/module-check`. Its rules are in [the module check's README](https://github.com/systemfsoftware/systemfsoftware/blob/main/packages/module-check/README.md).

## Coming from effect-cell-types

This package replaces `@systemfsoftware/effect-cell-types`, which gets no further releases.

- `Workflow.make` now requires `name`; pass the dotted operation name.
- Import `Workflow` from here. In an Effect call `yield* Workflow.decide(workflow, command)` instead of `workflow(command)` or `Effect.fromResult(workflow.decide(command))`. The workflow's `.decide(command)` remains the synchronous `Result` method for tests and library internals.
- `static [Workflow.InstrumentationBrand]` remains the class-side field-to-attribute map, now checked at compile time against the fields of the command, outcome or error schema. A command must be a schema class with fields; the label map is optional.
- Recorded span keys changed:
  - `cell.command_tag` becomes `workflow.<name>.command_tag`;
  - `cell.member_tags` becomes `workflow.<name>.member_tags`;
  - `cell.outcome` becomes `workflow.<name>.outcome`, which reads `list:<length>` for a list answer;
  - `workflow.<name>.result_class` is recorded on the span as `success` or `failure`;
  - command and outcome labelled fields keep the exact attribute keys their classes declare.
- Removed keys: `cell.name`, `cell.stacktrace`, `cell.decide_stacktrace`, `cell.declared`, `app.<name>.decision` and `app.<name>.failure`. The `app.<name>.duration` histogram is not emitted; the operation's `Effect.fn` span supplies duration.
- Repeated runs of one decision name in one operation use `.2` through `.8` suffixes and write no labelled fields; later runs are counted in `workflow.<name>.omitted`.
- Replace `Cell`, `Sandwich`, `Blueprint` and `Handle` with plain Effect programs and services.
