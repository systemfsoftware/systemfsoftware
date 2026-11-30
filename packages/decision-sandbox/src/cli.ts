import * as Function from 'effect/Function'
import { errorText } from './error-text.js'
import { jsonTextOf } from './json-text.js'
import { runSandbox, type SandboxOptions, type SandboxResult } from './mod.js'

type Opaque<A = unknown> = A

export interface CliIo {
  readonly write: (text: string) => void
}

export type CliOptions = Omit<SandboxOptions, 'entry'>

interface FlagSpec {
  readonly arity: 0 | 1
  readonly apply: (state: ParseState, value: string) => void
}

interface ParseState {
  readonly entries: Array<string>
  readonly conditions: Array<string>
  readonly aliases: Array<{ readonly module: string; readonly path: string }>
  readonly define: Record<string, string>
  readonly hostModules: Array<string>
  help: boolean
  runGlobal?: string
  timeoutMillis?: number
  liveModule?: string
}

const USAGE = [
  'Usage: decision-sandbox run <entry...> [options]',
  '',
  'Bundles each entry and runs it in a QuickJS sandbox without host capabilities.',
  'The bundle must set the run global (default __decisionSandboxRun) to a function;',
  'the sandbox calls it and returns its value.',
  '',
  'Options:',
  '  --condition <name>        esbuild resolve condition, repeatable',
  '  --alias <module>=<path>   replace a module specifier with a path, repeatable',
  '  --define <key>=<value>    esbuild define, repeatable',
  '  --host-module <specifier> treat a module as a host module (stub that throws), repeatable',
  '  --run-global <name>       global the bundle sets to its run function',
  '  --timeout-ms <millis>     deadline for load and run, per entry',
  '  --live-module <path>      the one module whose in-source block is live (the run subject)',
  '  --help                    print this text',
  '',
  'Exit status: 0 every entry ran; 1 an entry failed; 2 bad usage.',
].join('\n')

const pairOf = (value: string): readonly [string, string] | undefined => {
  const equals = value.indexOf('=')
  return equals <= 0 ? undefined : [value.slice(0, equals), value.slice(equals + 1)]
}

const requirePair = (value: string, flag: string): readonly [string, string] => {
  const pair = pairOf(value)
  if (pair === undefined) throw new Error(`${flag} wants <left>=<right>; received "${value}"`)
  return pair
}

const invalidCount = (value: number): boolean => !Number.isInteger(value) || value <= 0

const requireNumber = (value: string, flag: string): number => {
  const parsed = Number(value)
  if (invalidCount(parsed)) throw new Error(`${flag} wants a positive integer; received "${value}"`)
  return parsed
}

const FLAGS: ReadonlyMap<string, FlagSpec> = new Map([
  ['--condition', { arity: 1, apply: (state, value) => void state.conditions.push(value) }],
  ['--alias', {
    arity: 1,
    apply: (state, value) => {
      const [module, path] = requirePair(value, '--alias')
      state.aliases.push({ module, path })
    },
  }],
  ['--define', {
    arity: 1,
    apply: (state, value) => {
      const [key, text] = requirePair(value, '--define')
      state.define[key] = text
    },
  }],
  ['--host-module', { arity: 1, apply: (state, value) => void state.hostModules.push(value) }],
  ['--run-global', { arity: 1, apply: (state, value) => void (state.runGlobal = value) }],
  ['--timeout-ms', {
    arity: 1,
    apply: (state, value) => void (state.timeoutMillis = requireNumber(value, '--timeout-ms')),
  }],
  ['--live-module', { arity: 1, apply: (state, value) => void (state.liveModule = value) }],
  ['--help', { arity: 0, apply: (state) => void (state.help = true) }],
])

const newState = (): ParseState => ({
  entries: [],
  conditions: [],
  aliases: [],
  define: {},
  hostModules: [],
  help: false,
})

const isFlag = (token: string): boolean => token.startsWith('--')

const specOf = (flag: string): FlagSpec => {
  const spec = FLAGS.get(flag)
  if (spec === undefined) throw new Error(`unknown option "${flag}"`)
  return spec
}

const tokenAt = (args: ReadonlyArray<string>, index: number): string => args[index] ?? ''

const parseFlag = (state: ParseState, args: ReadonlyArray<string>, index: number): number => {
  const spec = specOf(tokenAt(args, index))
  spec.apply(state, tokenAt(args, index + 1))
  return index + 1 + spec.arity
}

const parseEntry = (state: ParseState, args: ReadonlyArray<string>, index: number): number => {
  state.entries.push(args[index] ?? '')
  return index + 1
}

const parseToken = (state: ParseState, args: ReadonlyArray<string>, index: number): number =>
  isFlag(tokenAt(args, index)) ? parseFlag(state, args, index) : parseEntry(state, args, index)

const parseTokens = (state: ParseState, args: ReadonlyArray<string>, index: number): void => {
  if (index >= args.length) return
  parseTokens(state, args, parseToken(state, args, index))
}

const runGlobalOption = (state: ParseState): { readonly runGlobal?: string } =>
  state.runGlobal === undefined ? {} : { runGlobal: state.runGlobal }

const timeoutOption = (state: ParseState): { readonly timeoutMillis?: number } =>
  state.timeoutMillis === undefined ? {} : { timeoutMillis: state.timeoutMillis }

const liveModuleOption = (state: ParseState): { readonly liveModule?: string } =>
  state.liveModule === undefined ? {} : { liveModule: state.liveModule }

const optionsOf = (state: ParseState): CliOptions => ({
  conditions: [...state.conditions],
  aliases: [...state.aliases],
  define: { ...state.define },
  hostModules: [...state.hostModules],
  ...runGlobalOption(state),
  ...timeoutOption(state),
  ...liveModuleOption(state),
})

const describe = (result: SandboxResult): string =>
  `${result.entry}: ${result.bundleBytes} bytes bundled in ${result.bundleMillis} ms, loaded in ${result.loadMillis} ms, ran in ${result.runMillis} ms, value ${
    jsonTextOf(result.value)
  }`

const absoluteEntry = (entry: string): string =>
  entry.startsWith('/') ? entry : new URL(entry, `file://${process.cwd()}/`).pathname

const liveModuleOf = (options: CliOptions): { readonly liveModule?: string } =>
  options.liveModule === undefined ? {} : { liveModule: absoluteEntry(options.liveModule) }

const sandboxOptionsOf = (entry: string, options: CliOptions): SandboxOptions => ({
  ...options,
  entry: absoluteEntry(entry),
  ...liveModuleOf(options),
})

const reportEntry = async (entry: string, options: CliOptions, io: CliIo): Promise<boolean> => {
  try {
    const result = await runSandbox(sandboxOptionsOf(entry, options))
    io.write(`${describe(result)}\n`)
    return true
  } catch (error) {
    io.write(`${entry}: ${errorText(error)}\n`)
    return false
  }
}

const statusOf = (outcomes: ReadonlyArray<boolean>): number => outcomes.every(Boolean) ? 0 : 1

const refuseEmpty = (io: CliIo): number => {
  io.write(`${USAGE}\n`)
  return 2
}

const runEntries = async (state: ParseState, io: CliIo): Promise<number> => {
  const outcomes = await Promise.all(state.entries.map((entry) => reportEntry(entry, optionsOf(state), io)))
  return statusOf(outcomes)
}

const refuse = (error: Opaque, io: CliIo): number => {
  io.write(`${errorText(error)}\n${USAGE}\n`)
  return 2
}

const helpOrRun = async (state: ParseState, io: CliIo): Promise<number> =>
  state.help ? printUsage(io) : dispatch(state, io)

const commandArgs = (args: ReadonlyArray<string>): ReadonlyArray<string> => args[0] === 'run' ? args.slice(1) : args

const execute = async (args: ReadonlyArray<string>, io: CliIo): Promise<number> => {
  const state = newState()
  parseTokens(state, commandArgs(args), 0)
  return helpOrRun(state, io)
}

const dispatch = async (state: ParseState, io: CliIo): Promise<number> =>
  state.entries.length === 0 ? refuseEmpty(io) : runEntries(state, io)

const printUsage = (io: CliIo): number => {
  io.write(`${USAGE}\n`)
  return 0
}

const runCliImpl = async (args: ReadonlyArray<string>, io: CliIo): Promise<number> => {
  try {
    return await execute(args, io)
  } catch (error) {
    return refuse(error, io)
  }
}

export const runCli: {
  (args: ReadonlyArray<string>, io: CliIo): Promise<number>
  (io: CliIo): (args: ReadonlyArray<string>) => Promise<number>
} = Function.dual(2, runCliImpl)
