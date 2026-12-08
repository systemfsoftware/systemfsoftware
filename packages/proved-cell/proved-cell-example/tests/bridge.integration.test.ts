import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Boundary } from '@systemfsoftware/proved-cell'
import { Effect, Layer, Result, Schema } from 'effect'
import {
  ApproveWorkflow,
  type CellError,
  type ConsWire,
  type LineWire,
  OrderCodec,
  ReasonCodec,
  type ReasonWire,
  RejectWorkflow,
  SubmitWorkflow,
} from 'proved-cell-example'

const Feature = makeFeature({ it })

const lineWire: LineWire = { $: 'Line', sku: 5, qty: 1, unit: 1000 }
const cons = (
  count: number,
): ConsWire => (count === 0 ? { $: 'Nil' } : { $: 'Con', head: lineWire, tail: cons(count - 1) })

const order = (id: number, lineCount: number, note: string) =>
  Result.getOrThrow(Schema.decodeResult(OrderCodec)({ $: 'Order', id, lines: cons(lineCount), note }))
const u32 = (n: number) => Result.getOrThrow(Schema.decodeResult(Boundary.U32)(n))
const u64 = (hi: number, lo: number) => Result.getOrThrow(Boundary.stampToU64({ hi, lo }))

const outcome = <A>(result: Result.Result<A, CellError>): string =>
  Result.isFailure(result) ? result.failure.reason._tag : 'done'

const status = <A, E>(result: Result.Result<A, E>): string => (Result.isFailure(result) ? 'refused' : 'accepted')

const reason = (tag: ReasonWire['$']) => Result.getOrThrow(Schema.decodeResult(ReasonCodec)({ $: tag }))

Feature('The proved-cell example through its bridge')
  .live('each step calls the compiled core through its workflow, and the schemas refuse what the core never receives')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'submit accepts a well-formed draft',
      Gherkin.Do.pipe(
        Given('a fitting draft and a stamp')(
          'input',
          () => Effect.succeed({ order: order(7, 1, 'abc'), stamp: u64(0, 100) }),
        ),
        When('the submit workflow decides')('out', (s) => Effect.succeed(SubmitWorkflow(s.input))),
        Then('it lands in the submitted state')((s, expect) => expect(outcome(s.out)).toBe('done')),
      ),
    )
    scenario(
      'submit refuses a draft with a zero id',
      Gherkin.Do.pipe(
        Given('a draft whose id is zero')(
          'input',
          () => Effect.succeed({ order: order(0, 1, 'abc'), stamp: u64(0, 100) }),
        ),
        When('the submit workflow decides')('out', (s) => Effect.succeed(SubmitWorkflow(s.input))),
        Then('the refusal names the broken constraint')((s, expect) => expect(outcome(s.out)).toBe('EmptyId')),
      ),
    )
    scenario(
      'approve accepts a well-formed submitted order',
      Gherkin.Do.pipe(
        Given('a fitting submission priced to its total')(
          'input',
          () => Effect.succeed({ order: order(7, 1, 'abc'), total: u32(1000), at: u64(0, 100), stamp: u64(0, 200) }),
        ),
        When('the approve workflow decides')('out', (s) => Effect.succeed(ApproveWorkflow(s.input))),
        Then('it lands in the approved state')((s, expect) => expect(outcome(s.out)).toBe('done')),
      ),
    )
    scenario(
      'approve refuses a stamp that precedes submission',
      Gherkin.Do.pipe(
        Given('a fitting submission decided at an earlier stamp')(
          'input',
          () => Effect.succeed({ order: order(7, 1, 'abc'), total: u32(1000), at: u64(0, 5), stamp: u64(0, 1) }),
        ),
        When('the approve workflow decides')('out', (s) => Effect.succeed(ApproveWorkflow(s.input))),
        Then('the refusal is the stamp gate')((s, expect) => expect(outcome(s.out)).toBe('StampWentBack')),
      ),
    )
    scenario(
      'reject accepts a well-formed submitted order',
      Gherkin.Do.pipe(
        Given('a fitting submission and a reason')(
          'input',
          () =>
            Effect.succeed({
              order: order(7, 1, 'abc'),
              total: u32(1000),
              at: u64(0, 100),
              stamp: u64(0, 200),
              reason: reason('TooManyLines'),
            }),
        ),
        When('the reject workflow decides')('out', (s) => Effect.succeed(RejectWorkflow(s.input))),
        Then('it lands in the rejected state')((s, expect) => expect(outcome(s.out)).toBe('done')),
      ),
    )
    scenario(
      'reject refuses an order priced to the wrong total',
      Gherkin.Do.pipe(
        Given('a submission whose total is not its price')(
          'input',
          () =>
            Effect.succeed({
              order: order(7, 1, 'abc'),
              total: u32(999),
              at: u64(0, 100),
              stamp: u64(0, 200),
              reason: reason('TooManyLines'),
            }),
        ),
        When('the reject workflow decides')('out', (s) => Effect.succeed(RejectWorkflow(s.input))),
        Then('the refusal is the price check')((s, expect) => expect(outcome(s.out)).toBe('PriceMismatch')),
      ),
    )
    scenario(
      'the concrete schemas refuse every out-of-range boundary input',
      Gherkin.Do.pipe(
        Given('boundary inputs the codecs must reject')('input', () =>
          Effect.succeed({
            bigU32: () => Schema.decodeResult(Boundary.U32)(5_000_000_000),
            nineLines: () => Schema.decodeResult(OrderCodec)({ $: 'Order', id: 7, lines: cons(9), note: 'abc' }),
            longNote: () =>
              Schema.decodeResult(OrderCodec)({ $: 'Order', id: 7, lines: cons(1), note: 'a'.repeat(65) }),
            unknownTag: () => Schema.decodeUnknownResult(ReasonCodec)({ $: 'Nope' }),
            stampOutOfRange: () => Schema.decodeResult(Boundary.StampWire)({ hi: 0, lo: 5_000_000_000 }),
          })),
        When('each codec decodes its boundary input')('observed', (s) =>
          Effect.succeed({
            bigU32: status(s.input.bigU32()),
            nineLines: status(s.input.nineLines()),
            longNote: status(s.input.longNote()),
            unknownTag: status(s.input.unknownTag()),
            stampOutOfRange: status(s.input.stampOutOfRange()),
          })),
        Then('every one is refused')((s, expect) =>
          expect(s.observed).toEqual({
            bigU32: 'refused',
            nineLines: 'refused',
            longNote: 'refused',
            unknownTag: 'refused',
            stampOutOfRange: 'refused',
          })
        ),
      ),
    )
  })
