import type { CpuTicks, MachineGauges, StallTotals } from './deadline.js'

interface CpuUsage {
  readonly user: number
  readonly system: number
}

interface CpuClocks {
  readonly threadCpuUsage?: () => CpuUsage
  readonly cpuUsage: () => CpuUsage
}

const hasProcess = (): boolean => typeof process !== 'undefined'

const ownUsageOf = (clocks: CpuClocks): CpuUsage => (clocks.threadCpuUsage ?? clocks.cpuUsage).call(clocks)

const millisecondsOf = (usage: CpuUsage): number => (usage.user + usage.system) / 1000

const cpuMs = (): number | null => hasProcess() ? millisecondsOf(ownUsageOf(process)) : null

const readOrNull = (path: string): string | null => {
  try {
    return process.getBuiltinModule('node:fs').readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

const readText = (path: string): string | null => hasProcess() ? readOrNull(path) : null

const firstCapture = (match: RegExpExecArray): string | null => match[1] ?? null

const captureOf = (pattern: RegExp, text: string): string | null => {
  const match = pattern.exec(text)
  return match === null ? null : firstCapture(match)
}

const capturedIn = (pattern: RegExp, text: string | null): string | null =>
  text === null ? null : captureOf(pattern, text)

const SOME_TOTAL = /^some .*total=(\d+)$/m

const FULL_TOTAL = /^full .*total=(\d+)$/m

const numberOrNull = (text: string | null): number | null => text === null ? null : Number(text)

const stallUs = (pattern: RegExp, text: string | null): number | null => numberOrNull(capturedIn(pattern, text))

const stalls = (): StallTotals => {
  const memory = readText('/proc/pressure/memory')
  return {
    cpuSomeUs: stallUs(SOME_TOTAL, readText('/proc/pressure/cpu')),
    memorySomeUs: stallUs(SOME_TOTAL, memory),
    memoryFullUs: stallUs(FULL_TOTAL, memory),
  }
}

const AGGREGATE_CPU = /^cpu\s+([\d\s]+)$/m

const STEAL_FIELD = 7

const ticksIn = (counted: ReadonlyArray<number>, steal: number | undefined): CpuTicks | null =>
  steal === undefined ? null : { steal, total: counted.reduce((sum, ticks) => sum + ticks, 0) }

const ticksOf = (fields: string): CpuTicks | null => {
  const counted = fields.trim().split(/\s+/).map(Number).slice(0, STEAL_FIELD + 1)
  return ticksIn(counted, counted[STEAL_FIELD])
}

const ticksFrom = (fields: string | null): CpuTicks | null => fields === null ? null : ticksOf(fields)

const cpuTicks = (): CpuTicks | null => ticksFrom(capturedIn(AGGREGATE_CPU, readText('/proc/stat')))

/** @internal */
export const liveMachineGauges: MachineGauges = {
  cpuMs,
  stalls,
  cpuTicks,
}
