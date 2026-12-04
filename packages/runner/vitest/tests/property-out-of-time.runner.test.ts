/**
 * A property that runs out of its test's time fails with its own failure: the tier it ran under, the draws it made
 * of that tier's budget, the time each draw took and the dev tier's budget beside it, so a reader sees why a dev run
 * passed. The clock is a fake one the scenario advances, never the wall clock.
 */
import { it, PropertyOutOfTime, type PropertySettings } from '@systemfsoftware/vitest'
import { type DrawClock, type FailureRecord, recordOfProperty } from '@systemfsoftware/vitest/failure'
import { Effect, Option, Schema } from 'effect'

const CI: PropertySettings = {
  tier: 'ci',
  runs: Option.none(),
  seed: Option.some(7),
  replay: Option.none(),
  commit: Option.none(),
}

const steppingClock = (timeoutMs: number, step: number): DrawClock => {
  let now = 0
  return {
    timeoutMs,
    now: () => {
      now += step
      return now
    },
  }
}

interface Machine {
  readonly cpuShare: number
  readonly cpuStall: number
  readonly memoryStall: number
}

const gaugedClock = (timeoutMs: number, step: number, machine: Machine): DrawClock => {
  let now = 0
  return {
    timeoutMs,
    now: () => {
      now += step
      return now
    },
    gauges: {
      cpuMs: () => now * machine.cpuShare,
      cpuTicks: () => ({ steal: 0, total: now }),
      stalls: () => ({
        cpuSomeUs: now * 1000 * machine.cpuStall,
        memorySomeUs: now * 1000 * machine.memoryStall,
        memoryFullUs: 0,
      }),
    },
  }
}

const withoutStallReadings = (timeoutMs: number, step: number, cpuShare: number): DrawClock => {
  let now = 0
  return {
    timeoutMs,
    now: () => {
      now += step
      return now
    },
    gauges: {
      cpuMs: () => now * cpuShare,
      cpuTicks: () => ({ steal: 0, total: now }),
      stalls: () => ({ cpuSomeUs: null, memorySomeUs: null, memoryFullUs: null }),
    },
  }
}

const identity = (value: number): number => value

const stoppedBeforeItsBudget = (failure: PropertyOutOfTime): boolean =>
  failure.draws > 0 && failure.draws < failure.property.runs

const holdsAlways = (): boolean => true

const runUnder = (name: string, clock: DrawClock) =>
  Effect.promise(() =>
    recordOfProperty({
      name,
      spec: { of: [Schema.Int] as const, subject: identity },
      holds: holdsAlways,
      settings: CI,
      clock,
    })
  )

const outOfTimeOf = (record: FailureRecord | undefined): PropertyOutOfTime => {
  if (record !== undefined && Schema.is(PropertyOutOfTime)(record.failure)) return record.failure
  throw new Error('expected a PropertyOutOfTime failure')
}

const rerunPrefixOf = (record: FailureRecord | undefined): string | undefined =>
  record?.record.split('\n').at(-1)?.split(' pnpm ')[0]

it('Should_FailNamingTheCiTierAndItsDraws_When_ThePropertyPassesItsStopPoint', function*({ expect }) {
  const failure = outOfTimeOf(yield* runUnder('∀x_SlowDraws_=x', steppingClock(1000, 10)))
  yield* expect({
    tier: failure.tier,
    runs: failure.property.runs,
    timeoutMs: failure.timeoutMs,
    stoppedBeforeItsBudget: stoppedBeforeItsBudget(failure),
  }).toEqual({ tier: 'ci', runs: 1000, timeoutMs: 1000, stoppedBeforeItsBudget: true })
})

it('Should_ExplainTheTierGapAndTheRerunWithoutTimeoutAdvice_When_ThePropertyRunsOutOfTime', function*({ expect }) {
  const message = outOfTimeOf(yield* runUnder('∀x_ExplainedDraws_=x', steppingClock(1000, 10))).message
  yield* expect({
    namesItsTier: message.includes('`ci` tier'),
    namesItsBudget: message.includes('of 1000 draws'),
    namesTheDevBudget: message.includes("`local` tier's 100"),
    givesTheRerun: message.includes('PROPERTY_TIER=ci PROPERTY_SEED=7'),
    saysTheLoadIsUnmeasured: message.includes('CPU time unavailable'),
    advisesARaisedTimeout: message.includes('timeout value'),
  }).toEqual({
    namesItsTier: true,
    namesItsBudget: true,
    namesTheDevBudget: true,
    givesTheRerun: true,
    saysTheLoadIsUnmeasured: true,
    advisesARaisedTimeout: false,
  })
})

it('Should_BlameTheRunnerAndNotTheTest_When_TheThreadGotLittleCpuWhileTasksWaitedForOne', function*({ expect }) {
  const starved = gaugedClock(1000, 10, { cpuShare: 0.1, cpuStall: 0.15, memoryStall: 0 })
  const message = outOfTimeOf(yield* runUnder('∀x_StarvedDraws_=x', starved)).message
  yield* expect({
    blamesTheRunner: message.includes('The runner starved this property'),
    givesTheCpuShare: message.includes('CPU share 10%'),
    tellsTheReaderToRewriteTheTest: message.includes('Make each draw cheaper'),
  }).toEqual({ blamesTheRunner: true, givesTheCpuShare: true, tellsTheReaderToRewriteTheTest: false })
})

it('Should_SayTheDrawsWaitedAndNotBlameTheRunner_When_TheThreadGotLittleCpuOnAnIdleRunner', function*({ expect }) {
  const waiting = gaugedClock(1000, 10, { cpuShare: 0.1, cpuStall: 0, memoryStall: 0 })
  const message = outOfTimeOf(yield* runUnder('∀x_WaitingDraws_=x', waiting)).message
  yield* expect({
    blamesTheRunner: message.includes('The runner starved this property'),
    saysTheDrawsWaited: message.includes('so the draws spent it waiting'),
  }).toEqual({ blamesTheRunner: false, saysTheDrawsWaited: true })
})

it(
  'Should_LeaveTheCauseOpenAndAdviseNoRewrite_When_TheThreadGotLittleCpuAndOnlyStealIsReadable',
  function*({ expect }) {
    const unmeasured = withoutStallReadings(1000, 10, 0.1)
    const message = outOfTimeOf(yield* runUnder('∀x_UnmeasuredDraws_=x', unmeasured)).message
    yield* expect({
      leavesTheCauseOpen: message.includes('the cause is undetermined'),
      claimsAnIdleRunner: message.includes('The runner was not contended'),
      advisesTakingWaitingOut: message.includes('Take the waiting out of the draw'),
      advisesCheaperDraws: message.includes('Make each draw cheaper'),
    }).toEqual({
      leavesTheCauseOpen: true,
      claimsAnIdleRunner: false,
      advisesTakingWaitingOut: false,
      advisesCheaperDraws: false,
    })
  },
)

it('Should_BlameTheRunner_When_MemoryPressureIsHighThoughTheThreadRan', function*({ expect }) {
  const reclaiming = gaugedClock(1000, 10, { cpuShare: 1, cpuStall: 0, memoryStall: 0.35 })
  const message = outOfTimeOf(yield* runUnder('∀x_ReclaimedDraws_=x', reclaiming)).message
  yield* expect({
    blamesTheRunner: message.includes('The runner starved this property'),
    namesTheMemoryStall: message.includes('waited on memory reclaim 35%'),
  }).toEqual({ blamesTheRunner: true, namesTheMemoryStall: true })
})

it('Should_ChargeTheDrawsTheirCpuCost_When_TheRunnerGaveThePropertyItsTime', function*({ expect }) {
  const idle = gaugedClock(1000, 10, { cpuShare: 1, cpuStall: 0.01, memoryStall: 0 })
  const message = outOfTimeOf(yield* runUnder('∀x_CostlyDraws_=x', idle)).message
  yield* expect({
    blamesTheRunner: message.includes('The runner starved this property'),
    givesTheCpuPerDraw: /Each draw cost \d+\.\d ms of CPU/.test(message),
    tellsTheReaderToMakeDrawsCheaper: message.includes('Make each draw cheaper'),
  }).toEqual({ blamesTheRunner: false, givesTheCpuPerDraw: true, tellsTheReaderToMakeDrawsCheaper: true })
})

it('Should_RerunAtTheTiersDepthAndSeed_When_ThePropertyRunsOutOfTime', function*({ expect }) {
  const record = yield* runUnder('∀x_RerunDraws_=x', steppingClock(1000, 10))
  yield* expect(rerunPrefixOf(record)).toEqual('  PROPERTY_TIER=ci PROPERTY_SEED=7')
})

it('Should_RunEveryDrawAndHold_When_TheClockNeverReachesTheStopPoint', function*({ expect }) {
  let draws = 0
  const counted = (): boolean => {
    draws += 1
    return true
  }
  const record = yield* Effect.promise(() =>
    recordOfProperty({
      name: '∀x_FastDraws_=x',
      spec: { of: [Schema.Int] as const, subject: identity },
      holds: counted,
      settings: CI,
      clock: steppingClock(1000, 0),
    })
  )
  yield* expect({ held: record === undefined, everyDrawRan: draws >= 1000 }).toEqual({ held: true, everyDrawRan: true })
})

it('Should_NeverStop_When_TheTestHasNoTimeout', function*({ expect }) {
  yield* expect(yield* runUnder('∀x_Untimed_=x', steppingClock(0, 1_000_000))).toBeUndefined()
})
