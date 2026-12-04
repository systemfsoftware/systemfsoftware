import type { CpuTicks, MachineGauges } from './deadline.js'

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

const SOME_AVG10 = /^some avg10=(\d+(?:\.\d+)?)/m

const numberOrNull = (text: string | null): number | null => text === null ? null : Number(text)

const someAvg10Of = (path: string): number | null => numberOrNull(capturedIn(SOME_AVG10, readText(path)))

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
  cpuPressure: () => someAvg10Of('/proc/pressure/cpu'),
  memoryPressure: () => someAvg10Of('/proc/pressure/memory'),
  cpuTicks,
}
