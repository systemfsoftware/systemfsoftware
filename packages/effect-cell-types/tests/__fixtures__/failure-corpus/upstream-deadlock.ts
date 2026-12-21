import { Sandwich, Workflow } from '@systemfsoftware/effect-cell-types'
import { pipe } from 'effect'
import { Deferred, Effect, Fiber, Match, Schema } from 'effect'
import * as Result from 'effect/Result'
import { CorpusDefect } from './defect-error.js'
import { Absent, Connected, EvaluateProbe, evaluateProbe } from './evidence.js'
import type { CorpusFixture } from './record.js'

const defectFile = 'packages/effect-cell-types/tests/__fixtures__/failure-corpus/upstream-deadlock.ts'

const PlanTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/tests/failure-corpus/ProbePlan')
type PlanTypeId = typeof PlanTypeId

export class ProbeAbsent
  extends Schema.TaggedClass<ProbeAbsent, { readonly brand: unique symbol }>()('ProbeAbsent', { guestPort: Schema.Int })
{
  readonly [PlanTypeId] = PlanTypeId
}

export class ProbeTcp
  extends Schema.TaggedClass<ProbeTcp, { readonly brand: unique symbol }>()('ProbeTcp', { guestPort: Schema.Int })
{
  readonly [PlanTypeId] = PlanTypeId
}

export const ProbePlan = Schema.Union([ProbeAbsent, ProbeTcp])
export type ProbePlan = typeof ProbePlan.Type

export class ResolveProbe
  extends Schema.TaggedClass<ResolveProbe, { readonly brand: unique symbol }>()('ResolveProbe', {
    guestPort: Schema.Int,
  })
{
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

export const resolveProbe = Workflow.make({
  command: ResolveProbe,
  decision: ProbePlan,
  error: Schema.Never,
  decide: (command): Result.Result<ProbePlan, never> =>
    Result.succeed(ProbeAbsent.make({ guestPort: command.guestPort })),
})

const resolveCell = pipe(
  Sandwich.named('probe_condition_resolve'),
  Sandwich.read((command: ResolveProbe) => Effect.succeed(command)),
  Sandwich.decide(resolveProbe, {
    ProbeAbsent: (_plan, _command) => Effect.succeed(EvaluateProbe.make({ evidence: Absent.make({}) })),
    ProbeTcp: (_plan, _command) => Effect.succeed(EvaluateProbe.make({ evidence: Connected.make({}) })),
    CommandRejected: (rejected) => Effect.die(CorpusDefect.make({ defectFile, detail: rejected.issue })),
  }),
  Sandwich.write,
)

const evaluateCell = pipe(
  Sandwich.named('probe_condition'),
  Sandwich.read((command: EvaluateProbe) => Effect.succeed(command)),
  Sandwich.decide(evaluateProbe, {
    Satisfied: (verdict) => Effect.succeed(verdict),
    NotYet: (verdict) => Effect.succeed(verdict),
    CommandRejected: (rejected) => Effect.die(CorpusDefect.make({ defectFile, detail: rejected.issue })),
  }),
  Sandwich.write,
)

const program = Effect.gen(function*() {
  const settled = yield* Deferred.make<void>()
  const worker = yield* Effect.forkChild(Effect.gen(function*() {
    const evidence = yield* resolveCell.run(ResolveProbe.make({ guestPort: 8080 }))
    const verdict = yield* evaluateCell.run(evidence)
    yield* Match.value(verdict).pipe(
      Match.tag('Satisfied', () => Deferred.succeed(settled, undefined)),
      Match.orElse(() => Effect.void),
    )
  }))
  yield* Deferred.await(settled)
  yield* Fiber.join(worker)
})

export const upstreamDeadlock: CorpusFixture = {
  name: 'an upstream cell that reports a mapped port absent',
  defectFile,
  expectedFirstLocationFile: defectFile,
  program,
}
