import { Kernel } from '@systemfsoftware/effect-sim-kernel'
import type { Asserted, Check, Expect } from '@systemfsoftware/vitest'
import { Cause, Effect, Exit, Fiber, Function, Match, Option, Schema } from 'effect'
import { absurd } from 'effect/Function'
import * as Result from 'effect/Result'
import * as fc from 'fast-check'

import { DisparityFailure } from './DisparityFailure.schema.js'
import { formatDisparity, renderExit, renderUnknown } from './DisparityReporter.js'
import { Agreed, type DualExitJudgement, JudgeDualExits } from './judge-dual-exits.schema.js'
import { judgeDualExits } from './judge-dual-exits.workflow.js'
import { SelectDisagreementAttempt } from './select-disagreement-attempt.schema.js'
import { selectDisagreementAttempt } from './select-disagreement-attempt.workflow.js'

export interface DualExecutionSupervisorOptions {
  readonly runBudget?: number
  readonly hostBound?: HostBound
}

export interface HostBound {
  readonly timeout: number
  readonly reason: string
}

type Exits<OutputA, OutputB, E> = readonly [Exit.Exit<OutputA, E>, Exit.Exit<OutputB, E>]

type DualProgram<OutputA, OutputB, E> = Effect.Effect<Exits<OutputA, OutputB, E>>

type DualRun<OutputA, OutputB, E> = Kernel.RunResult<Exits<OutputA, OutputB, E>, never>

const decisionOf = <A>(result: Result.Result<A, never>): A =>
  Result.match(result, {
    onFailure: (unreachable: never): A => absurd(unreachable),
    onSuccess: (decision: A): A => decision,
  })

const runDualImpl = <InputA, InputB, OutputA, OutputB, E>(
  targetA: (input: InputA) => Effect.Effect<OutputA, E>,
  targetB: (input: InputB) => Effect.Effect<OutputB, E>,
  inputA: InputA,
  inputB: InputB,
): DualProgram<OutputA, OutputB, E> =>
  Effect.gen(function*() {
    const reference = yield* Effect.forkChild(Effect.exit(targetA(inputA)))
    const candidate = yield* Effect.forkChild(Effect.exit(targetB(inputB)))
    const referenceOutcome = yield* Fiber.join(reference)
    const candidateOutcome = yield* Fiber.join(candidate)
    return [referenceOutcome, candidateOutcome]
  })

const bothSucceeded = <A, B, E>(
  exits: readonly [Exit.Exit<A, E>, Exit.Exit<B, E>],
): exits is readonly [Exit.Success<A, E>, Exit.Success<B, E>] => Exit.isSuccess(exits[0]) && Exit.isSuccess(exits[1])

const bothFailed = <A, B, E>(
  exits: readonly [Exit.Exit<A, E>, Exit.Exit<B, E>],
): exits is readonly [Exit.Failure<A, E>, Exit.Failure<B, E>] => Exit.isFailure(exits[0]) && Exit.isFailure(exits[1])

type StringRecord<V = unknown> = Record<string, V>
type StringEntry<V = unknown> = [string, V]

const ownFields = (error: Error): StringRecord => {
  const entries: Array<StringEntry> = Object.entries(error)
  return Object.fromEntries(entries)
}

const errorIdentity = (error: Error): string => `${error.name}:${error.message}:${renderUnknown(ownFields(error))}`

const failureFingerprint = <E>(cause: Cause.Cause<E>): string => Cause.prettyErrors(cause).map(errorIdentity).join('\n')

const failuresMatch = <A, B, E>(exits: readonly [Exit.Exit<A, E>, Exit.Exit<B, E>]): boolean => {
  if (!bothFailed(exits)) return false
  return failureFingerprint(exits[0].cause) === failureFingerprint(exits[1].cause)
}

const oracleHeldOf = <OutputA, OutputB, E>(
  exits: Exits<OutputA, OutputB, E>,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
): boolean => (bothSucceeded(exits) ? oracle(exits[0].value, exits[1].value) : false)

const judgementOf = <OutputA, OutputB, E>(
  exits: Exits<OutputA, OutputB, E>,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
): DualExitJudgement =>
  decisionOf(
    judgeDualExits(
      JudgeDualExits.make({
        bothSucceeded: bothSucceeded(exits),
        oracleHeld: oracleHeldOf(exits, oracle),
        failuresMatch: failuresMatch(exits),
      }),
    ),
  )

const completedExitOf = <A, E>(run: Kernel.RunResult<A, never>): Exit.Exit<A, E> | undefined =>
  'exit' in run ? run.exit : undefined

const successValueOf = <A, E>(exit: Exit.Exit<A, E>): A | undefined => (Exit.isSuccess(exit) ? exit.value : undefined)

const outcomeOf = <OutputA, OutputB, E>(
  run: DualRun<OutputA, OutputB, E>,
): Exits<OutputA, OutputB, E> | undefined => {
  const completed = completedExitOf(run)
  return completed === undefined ? undefined : successValueOf(completed)
}

const holds = <OutputA, OutputB, E>(
  run: DualRun<OutputA, OutputB, E>,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
): boolean => {
  const outcome = outcomeOf(run)
  return outcome === undefined ? false : Schema.is(Agreed)(judgementOf(outcome, oracle))
}

const disagrees = <OutputA, OutputB, E>(
  run: DualRun<OutputA, OutputB, E>,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
): boolean => !holds(run, oracle)

interface Attempt<OutputA, OutputB, E> {
  readonly run: DualRun<OutputA, OutputB, E>
  readonly schedule: string
}

const ORDER_SCHEDULE = 'effect order'

interface CaseRuns<OutputA, OutputB, E> {
  readonly order: DualRun<OutputA, OutputB, E>
  readonly seeded: DualRun<OutputA, OutputB, E>
}

const caseRunsOf = <OutputA, OutputB, E>(
  program: DualProgram<OutputA, OutputB, E>,
  seed: number,
): Promise<CaseRuns<OutputA, OutputB, E>> =>
  Kernel.run(program).then((order) => {
    const options = {
      choose: Kernel.pick({ seed, depth: Kernel.pctDepth, steps: Kernel.PctStepCount.make(order.steps.length) }),
    }
    return Kernel.run(program, options).then((seeded) => ({ order, seeded }))
  })

const disagreementOf = <OutputA, OutputB, E>(
  runs: CaseRuns<OutputA, OutputB, E>,
  seed: number,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
): Attempt<OutputA, OutputB, E> | undefined => {
  const selection = decisionOf(
    selectDisagreementAttempt(
      SelectDisagreementAttempt.make({
        orderDisagrees: disagrees(runs.order, oracle),
        seededDisagrees: disagrees(runs.seeded, oracle),
      }),
    ),
  )
  return Match.value(selection).pipe(
    Match.tag('DisagreedOnOrder', (): Attempt<OutputA, OutputB, E> | undefined => ({
      run: runs.order,
      schedule: ORDER_SCHEDULE,
    })),
    Match.tag('DisagreedOnSeeded', (): Attempt<OutputA, OutputB, E> | undefined => ({
      run: runs.seeded,
      schedule: `pct seed ${seed}`,
    })),
    Match.tag('NoDisagreement', (): Attempt<OutputA, OutputB, E> | undefined => undefined),
    Match.exhaustive,
  )
}

const DEFAULT_OPTIONS = { runBudget: 100 } as const

const toFcParameters = <Input>(
  options?: DualExecutionSupervisorOptions,
): fc.Parameters<[Input, number]> => ({ numRuns: { ...DEFAULT_OPTIONS, ...options }.runBudget })

const reproOf = (seed: number, path: string | undefined): string =>
  `fc.assert(property, { seed: ${seed}, path: "${path ?? ''}" })`

type FailedCase<Input> = Extract<
  fc.RunDetails<[Input, number]>,
  { readonly failed: true; readonly counterexample: [Input, number] }
>

const isFailedWithCounterexample = <Input>(
  details: fc.RunDetails<[Input, number]>,
): details is FailedCase<Input> => details.failed && details.counterexample !== null

export interface DifferentialReport {
  readonly holds: boolean
  readonly report: string
}

const held: DifferentialReport = { holds: true, report: '' }

const disparate = (report: string): DifferentialReport => ({ holds: false, report })

const reportCheckImpl = (report: DifferentialReport, expect: Expect): Check =>
  report.holds
    ? expect(report, report.report).toEqual(held)
    : Effect.die(DisparityFailure.make({ report: report.report }))

export const reportCheck: {
  (expect: Expect): (report: DifferentialReport) => Check
  (report: DifferentialReport, expect: Expect): Check
} = Function.dual(2, reportCheckImpl)

const inconclusiveReport = <Input>(details: fc.RunDetails<[Input, number]>): DifferentialReport =>
  disparate(formatDisparity({
    input: '(inconclusive run — no counterexample produced)',
    outputA: '(not executed)',
    outputB: '(not executed)',
    trace:
      `seed ${details.seed}, runs ${details.numRuns}, skipped ${details.numSkips}, interrupted ${details.interrupted}`,
    reproSnippet: 'raise runBudget, or loosen the arbitrary so draws stop skipping',
  }))

type FollowUp<Input, Err = unknown> = { readonly ok: true; readonly value: Input } | {
  readonly ok: false
  readonly error: Err
}

const followUpOf = <Input>(secondInput: (input: Input) => Input, input: Input): FollowUp<Input> => {
  try {
    return { ok: true, value: secondInput(input) }
  } catch (error) {
    return { ok: false, error }
  }
}

const transformThrewReport = <Input, E = unknown>(
  details: FailedCase<Input>,
  input: Input,
  error: E,
): DifferentialReport =>
  disparate(formatDisparity({
    input,
    outputA: '(input transform threw while re-running the minimal counterexample)',
    outputB: renderUnknown(error),
    trace: `seed ${details.seed}, path ${details.counterexamplePath}`,
    reproSnippet: reproOf(details.seed, details.counterexamplePath),
  }))

interface DisparitySides {
  readonly outputA: string
  readonly outputB: string
}

const UNEXECUTED_SIDES: DisparitySides = { outputA: '(not executed)', outputB: '(not executed)' }

const renderedSidesOf = <OutputA, OutputB, E>(outcome: Exits<OutputA, OutputB, E> | undefined): DisparitySides =>
  outcome === undefined
    ? UNEXECUTED_SIDES
    : { outputA: renderExit(outcome[0]), outputB: renderExit(outcome[1]) }

const scheduleTraceOf = <Input, OutputA, OutputB, E>(
  details: FailedCase<Input>,
  schedule: string,
  shrunk: Kernel.ShrinkOutcome<Exits<OutputA, OutputB, E>, never>,
): string => {
  const kernel = 'failure' in shrunk.result ? ` kernel reported ${renderUnknown(shrunk.result.failure)}` : ''
  return `fc seed ${details.seed}, path "${details.counterexamplePath}"; schedule: ${schedule},` +
    ` deviations ${shrunk.deviations}, steps ${shrunk.result.steps.length},` +
    ` path [${shrunk.path.map(String).join(',')}],${kernel}`
}

const disparityOf = <Input, Described, OutputA, OutputB, E>(
  details: FailedCase<Input>,
  described: Described,
  schedule: string,
  shrunk: Kernel.ShrinkOutcome<Exits<OutputA, OutputB, E>, never>,
): DifferentialReport => {
  const sides = renderedSidesOf(outcomeOf(shrunk.result))
  return disparate(formatDisparity({
    input: described,
    outputA: sides.outputA,
    outputB: sides.outputB,
    trace: scheduleTraceOf(details, schedule, shrunk),
    reproSnippet: reproOf(details.seed, details.counterexamplePath),
  }))
}

interface Comparison<Input, Described, OutputA, OutputB, E> {
  readonly targetA: (input: Input) => Effect.Effect<OutputA, E>
  readonly targetB: (input: Input) => Effect.Effect<OutputB, E>
  readonly secondInput: (input: Input) => Input
  readonly describeInput: (input: Input, followUp: Input) => Described
  readonly arb: fc.Arbitrary<Input>
  readonly oracle: (outputA: OutputA, outputB: OutputB) => boolean
  readonly options?: DualExecutionSupervisorOptions | undefined
}

const programOf = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  input: Input,
): DualProgram<OutputA, OutputB, E> | undefined => {
  const followUp = followUpOf(comparison.secondInput, input)
  return followUp.ok
    ? runDualImpl(comparison.targetA, comparison.targetB, input, followUp.value)
    : undefined
}

const caseHolds = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  input: Input,
  seed: number,
): Promise<boolean> => {
  const program = programOf(comparison, input)
  if (program === undefined) return Promise.resolve(false)
  return caseRunsOf(program, seed).then((runs) => disagreementOf(runs, seed, comparison.oracle) === undefined)
}

type Field<A = unknown> = A

const renderThrown = (thrown: Field): string => {
  if (thrown instanceof Error) return `${thrown.name}: ${thrown.message}`
  return renderUnknown(thrown)
}

const contradictionReport = <Input, Described, OutputA, OutputB, E>(
  details: FailedCase<Input>,
  described: Described,
  runs: CaseRuns<OutputA, OutputB, E>,
): DifferentialReport => {
  const order = renderedSidesOf(outcomeOf(runs.order))
  const seeded = renderedSidesOf(outcomeOf(runs.seeded))
  const thrown = details.errorInstance === null
    ? ''
    : ` the generated case threw: ${renderThrown(details.errorInstance)}`
  return disparate(formatDisparity({
    input: described,
    outputA: `replayed order run: ${order.outputA} | seeded run: ${seeded.outputA}`,
    outputB: `replayed order run: ${order.outputB} | seeded run: ${seeded.outputB}`,
    trace:
      `fc seed ${details.seed}, path "${details.counterexamplePath}"; the generated case replayed without a disagreement.${thrown}`,
    reproSnippet: reproOf(details.seed, details.counterexamplePath),
  }))
}

const SEARCH_SCHEDULE = 'search with 1 preemption'

const searchedReportOf = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  details: FailedCase<Input>,
  described: Described,
  program: DualProgram<OutputA, OutputB, E>,
  found: Kernel.SearchFailure<Exits<OutputA, OutputB, E>, never>,
): Promise<DifferentialReport> =>
  Kernel.shrink(program, {
    path: found.path,
    isFailure: (run: DualRun<OutputA, OutputB, E>) => disagrees(run, comparison.oracle),
  }).then((shrunk) => disparityOf(details, described, SEARCH_SCHEDULE, shrunk))

const caseReportOf = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  details: FailedCase<Input>,
  described: Described,
  seed: number,
  program: DualProgram<OutputA, OutputB, E>,
  runs: CaseRuns<OutputA, OutputB, E>,
): Promise<DifferentialReport> => {
  const attempt = disagreementOf(runs, seed, comparison.oracle)
  if (attempt === undefined) return Promise.resolve(contradictionReport(details, described, runs))
  return Kernel.shrink(program, {
    path: attempt.run.decisions,
    isFailure: (run: DualRun<OutputA, OutputB, E>) => disagrees(run, comparison.oracle),
  }).then((shrunk) => disparityOf(details, described, attempt.schedule, shrunk))
}

const shrunkReportOf = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  details: FailedCase<Input>,
  described: Described,
  seed: number,
  program: DualProgram<OutputA, OutputB, E>,
): Promise<DifferentialReport> =>
  caseRunsOf(program, seed).then((runs) =>
    Kernel.search(program, {
      preemptions: 1,
      isFailure: (run: DualRun<OutputA, OutputB, E>) => disagrees(run, comparison.oracle),
    }).then((outcome) => {
      const found = outcome.failures[0]
      if (found === undefined) return caseReportOf(comparison, details, described, seed, program, runs)
      return searchedReportOf(comparison, details, described, program, found)
    })
  )

const counterexampleReport = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  details: FailedCase<Input>,
  input: Input,
  seed: number,
): Promise<DifferentialReport> => {
  const followUp = followUpOf(comparison.secondInput, input)
  if (!followUp.ok) return Promise.resolve(transformThrewReport(details, input, followUp.error))
  const program = runDualImpl(comparison.targetA, comparison.targetB, input, followUp.value)
  const described = comparison.describeInput(input, followUp.value)
  return shrunkReportOf(comparison, details, described, seed, program)
}

const failureReportOf = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  details: fc.RunDetails<[Input, number]>,
): Promise<DifferentialReport> => {
  if (!isFailedWithCounterexample(details)) return Promise.resolve(inconclusiveReport(details))
  const [input, seed] = details.counterexample
  return counterexampleReport(comparison, details, input, seed)
}

const isReported = <Input>(details: fc.RunDetails<[Input, number]>): boolean => details.failed || details.interrupted

const runDetailsOf = <Ts>(
  property: fc.Property<Ts>,
  parameters: fc.Parameters<Ts>,
): Promise<fc.RunDetails<Ts>> => {
  const completed: { details: Option.Option<fc.RunDetails<Ts>> } = { details: Option.none() }
  return fc.assert(property, {
    ...parameters,
    noDefaultPlugins: true,
    plugins: [() => ({
      onAllRunsComplete: (details) => {
        completed.details = Option.some(details)
      },
    })],
  }).then(() => Option.getOrThrow(completed.details))
}

const exploredChecked = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
): Promise<DifferentialReport> => {
  const property = fc.property(
    comparison.arb,
    fc.nat(),
    (input: Input, seed: number) => caseHolds(comparison, input, seed),
  )
  return runDetailsOf(property, toFcParameters<Input>(comparison.options)).then((details) =>
    isReported(details) ? failureReportOf(comparison, details) : held
  )
}

const liveExitsOf = <OutputA, OutputB, E>(
  program: DualProgram<OutputA, OutputB, E>,
): Promise<Exits<OutputA, OutputB, E>> => Effect.runPromise(program)

const liveAgreed = <OutputA, OutputB, E>(
  exits: Exits<OutputA, OutputB, E>,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
): boolean => Schema.is(Agreed)(judgementOf(exits, oracle))

interface LastDisagreement<OutputA, OutputB, E> {
  exits: Option.Option<Exits<OutputA, OutputB, E>>
}

const liveCaseHolds = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  last: LastDisagreement<OutputA, OutputB, E>,
) =>
(input: Input): Promise<boolean> => {
  const program = programOf(comparison, input)
  if (program === undefined) return Promise.resolve(false)
  return liveExitsOf(program).then((exits) => {
    const agreed = liveAgreed(exits, comparison.oracle)
    if (!agreed) last.exits = Option.some(exits)
    return agreed
  })
}

const liveDisparityOf = <Input, Described, OutputA, OutputB, E>(
  details: FailedCase<Input>,
  described: Described,
  bound: HostBound,
  exits: Exits<OutputA, OutputB, E>,
): DifferentialReport =>
  disparate(formatDisparity({
    input: described,
    outputA: renderExit(exits[0]),
    outputB: renderExit(exits[1]),
    trace:
      `fc seed ${details.seed}, path "${details.counterexamplePath}"; ran once on Effect's runtime, host-bound: ${bound.reason}`,
    reproSnippet: reproOf(details.seed, details.counterexamplePath),
  }))

const liveCounterexampleReport = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  details: FailedCase<Input>,
  bound: HostBound,
  last: LastDisagreement<OutputA, OutputB, E>,
): DifferentialReport => {
  const [input] = details.counterexample
  const followUp = followUpOf(comparison.secondInput, input)
  if (!followUp.ok) return transformThrewReport(details, input, followUp.error)
  const described = comparison.describeInput(input, followUp.value)
  return Option.match(last.exits, {
    onNone: () => inconclusiveReport(details),
    onSome: (exits) => liveDisparityOf(details, described, bound, exits),
  })
}

const liveFailureReportOf = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  details: fc.RunDetails<[Input, number]>,
  bound: HostBound,
  last: LastDisagreement<OutputA, OutputB, E>,
): DifferentialReport =>
  isFailedWithCounterexample(details)
    ? liveCounterexampleReport(comparison, details, bound, last)
    : inconclusiveReport(details)

const liveChecked = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
  bound: HostBound,
): Promise<DifferentialReport> => {
  const last: LastDisagreement<OutputA, OutputB, E> = { exits: Option.none() }
  const holds = liveCaseHolds(comparison, last)
  const property = fc.property(
    comparison.arb,
    fc.constant(0),
    (...[input]: [Input, number]) => holds(input),
  )
  return runDetailsOf(property, toFcParameters<Input>(comparison.options)).then((details) =>
    isReported(details) ? liveFailureReportOf(comparison, details, bound, last) : held
  )
}

const checked = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
): Promise<DifferentialReport> =>
  Option.match(Option.fromNullishOr(comparison.options?.hostBound), {
    onNone: () => exploredChecked(comparison),
    onSome: (bound) => liveChecked(comparison, bound),
  })

const supervised = <Input, Described, OutputA, OutputB, E>(
  comparison: Comparison<Input, Described, OutputA, OutputB, E>,
): Effect.Effect<DifferentialReport, never> => Effect.promise(() => checked(comparison))

const differentialReportImpl = <Input, OutputA, OutputB, E>(
  targetA: (input: Input) => Effect.Effect<OutputA, E>,
  targetB: (input: Input) => Effect.Effect<OutputB, E>,
  arb: fc.Arbitrary<Input>,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
  options?: DualExecutionSupervisorOptions,
): Effect.Effect<DifferentialReport, never> =>
  supervised({
    targetA,
    targetB,
    secondInput: Function.identity,
    describeInput: Function.identity,
    arb,
    oracle,
    options,
  })

export const differentialReport: {
  <Input, OutputA, OutputB, E>(
    targetB: (input: Input) => Effect.Effect<OutputB, E>,
    arb: fc.Arbitrary<Input>,
    oracle: (outputA: OutputA, outputB: OutputB) => boolean,
    options?: DualExecutionSupervisorOptions,
  ): (targetA: (input: Input) => Effect.Effect<OutputA, E>) => Effect.Effect<DifferentialReport, never>
  <Input, OutputA, OutputB, E>(
    targetA: (input: Input) => Effect.Effect<OutputA, E>,
    targetB: (input: Input) => Effect.Effect<OutputB, E>,
    arb: fc.Arbitrary<Input>,
    oracle: (outputA: OutputA, outputB: OutputB) => boolean,
    options?: DualExecutionSupervisorOptions,
  ): Effect.Effect<DifferentialReport, never>
} = Function.dual((args: IArguments) => typeof args[3] === 'function', differentialReportImpl)

const runDifferentialWithShrinkImpl = <Input, OutputA, OutputB, E>(
  targetA: (input: Input) => Effect.Effect<OutputA, E>,
  targetB: (input: Input) => Effect.Effect<OutputB, E>,
  arb: fc.Arbitrary<Input>,
  oracle: (outputA: OutputA, outputB: OutputB) => boolean,
  expect: Expect,
  options?: DualExecutionSupervisorOptions,
): Effect.Effect<void, never, Asserted> =>
  Effect.flatMap(
    differentialReportImpl(targetA, targetB, arb, oracle, options),
    (report) => reportCheckImpl(report, expect),
  )

export const runDifferentialWithShrink: {
  <Input, OutputA, OutputB, E>(
    targetB: (input: Input) => Effect.Effect<OutputB, E>,
    arb: fc.Arbitrary<Input>,
    oracle: (outputA: OutputA, outputB: OutputB) => boolean,
    expect: Expect,
    options?: DualExecutionSupervisorOptions,
  ): (targetA: (input: Input) => Effect.Effect<OutputA, E>) => Effect.Effect<void, never, Asserted>
  <Input, OutputA, OutputB, E>(
    targetA: (input: Input) => Effect.Effect<OutputA, E>,
    targetB: (input: Input) => Effect.Effect<OutputB, E>,
    arb: fc.Arbitrary<Input>,
    oracle: (outputA: OutputA, outputB: OutputB) => boolean,
    expect: Expect,
    options?: DualExecutionSupervisorOptions,
  ): Effect.Effect<void, never, Asserted>
} = Function.dual((args: IArguments) => typeof args[1] === 'function', runDifferentialWithShrinkImpl)

const metamorphicDescription = <Input>(
  seed: Input,
  followUp: Input,
): { readonly seed: Input; readonly followUp: Input } => ({ seed, followUp })

const metamorphicReportImpl = <Input, Output, E>(
  system: (input: Input) => Effect.Effect<Output, E>,
  arb: fc.Arbitrary<Input>,
  transformInput: (input: Input) => Input,
  relation: (outputA: Output, outputB: Output) => boolean,
  options?: DualExecutionSupervisorOptions,
): Effect.Effect<DifferentialReport, never> =>
  supervised({
    targetA: system,
    targetB: system,
    secondInput: transformInput,
    describeInput: metamorphicDescription,
    arb,
    oracle: relation,
    options,
  })

export const metamorphicReport: {
  <Input, Output, E>(
    arb: fc.Arbitrary<Input>,
    transformInput: (input: Input) => Input,
    relation: (outputA: Output, outputB: Output) => boolean,
    options?: DualExecutionSupervisorOptions,
  ): (system: (input: Input) => Effect.Effect<Output, E>) => Effect.Effect<DifferentialReport, never>
  <Input, Output, E>(
    system: (input: Input) => Effect.Effect<Output, E>,
    arb: fc.Arbitrary<Input>,
    transformInput: (input: Input) => Input,
    relation: (outputA: Output, outputB: Output) => boolean,
    options?: DualExecutionSupervisorOptions,
  ): Effect.Effect<DifferentialReport, never>
} = Function.dual((args: IArguments) => typeof args[3] === 'function', metamorphicReportImpl)

const runMetamorphicWithShrinkImpl = <Input, Output, E>(
  system: (input: Input) => Effect.Effect<Output, E>,
  arb: fc.Arbitrary<Input>,
  transformInput: (input: Input) => Input,
  relation: (outputA: Output, outputB: Output) => boolean,
  expect: Expect,
  options?: DualExecutionSupervisorOptions,
): Effect.Effect<void, never, Asserted> =>
  Effect.flatMap(
    metamorphicReportImpl(system, arb, transformInput, relation, options),
    (report) => reportCheckImpl(report, expect),
  )

export const runMetamorphicWithShrink: {
  <Input, Output, E>(
    arb: fc.Arbitrary<Input>,
    transformInput: (input: Input) => Input,
    relation: (outputA: Output, outputB: Output) => boolean,
    expect: Expect,
    options?: DualExecutionSupervisorOptions,
  ): (system: (input: Input) => Effect.Effect<Output, E>) => Effect.Effect<void, never, Asserted>
  <Input, Output, E>(
    system: (input: Input) => Effect.Effect<Output, E>,
    arb: fc.Arbitrary<Input>,
    transformInput: (input: Input) => Input,
    relation: (outputA: Output, outputB: Output) => boolean,
    expect: Expect,
    options?: DualExecutionSupervisorOptions,
  ): Effect.Effect<void, never, Asserted>
} = Function.dual((args: IArguments) => typeof args[0] === 'function', runMetamorphicWithShrinkImpl)

// Structural slices of vitest's TestOptions and TestContext: naming vitest's own types in this
// published module inlines vitest's declarations into the bundled d.ts.
type CheckOptions = { readonly timeout: number }

type AnnotatedContext<Annotation> = { readonly annotate: (message: string) => Promise<Annotation> } | null

type Announcement = <Annotation>(ctx: AnnotatedContext<Annotation>) => Effect.Effect<void>

const UNTIMED: CheckOptions = { timeout: 0 }

const silent: Announcement = () => Effect.void

const announcerFor = (bound: HostBound): Announcement => (ctx) =>
  ctx === null
    ? Effect.void
    : Effect.asVoid(Effect.promise(() => ctx.annotate(`host-bound check: ${bound.reason}`)))

export const checkOptions = (options?: DualExecutionSupervisorOptions): CheckOptions =>
  Option.match(Option.fromNullishOr(options?.hostBound), {
    onNone: () => UNTIMED,
    onSome: (bound) => ({ timeout: bound.timeout }),
  })

export const announceHostBound = (
  options?: DualExecutionSupervisorOptions,
): Announcement =>
  Option.match(Option.fromNullishOr(options?.hostBound), { onNone: () => silent, onSome: announcerFor })
