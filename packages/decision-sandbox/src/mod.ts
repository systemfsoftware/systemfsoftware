import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as Clock from 'effect/Clock'
import * as Effect from 'effect/Effect'
import { bundle, type BundleOptions, type SandboxAlias } from './bundle.js'
import { SandboxError } from './sandbox-error.schema.js'
import { runBundle, type SandboxRunOptions } from './sandbox.js'

type Opaque<A = unknown> = A

export interface SandboxOptions {
  readonly entry: string
  readonly conditions?: ReadonlyArray<string>
  readonly aliases?: ReadonlyArray<SandboxAlias>
  readonly define?: Readonly<Record<string, string>>
  readonly hostModules?: ReadonlyArray<string>
  readonly runGlobal?: string
  readonly timeoutMillis?: number
  readonly liveModule?: string
}

export interface SandboxResult {
  readonly entry: string
  readonly bundleBytes: number
  readonly bundleMillis: number
  readonly loadMillis: number
  readonly runMillis: number
  readonly value: Opaque
}

const DEFAULT_RUN_GLOBAL = '__decisionSandboxRun'
const DEFAULT_TIMEOUT_MILLIS = 30_000

const conditionsOf = (options: SandboxOptions): ReadonlyArray<string> => options.conditions ?? []
const aliasesOf = (options: SandboxOptions): ReadonlyArray<SandboxAlias> => options.aliases ?? []
const defineOf = (options: SandboxOptions): Readonly<Record<string, string>> => options.define ?? {}
const hostModulesOf = (options: SandboxOptions): ReadonlyArray<string> => options.hostModules ?? []
const runGlobalOf = (options: SandboxOptions): string => options.runGlobal ?? DEFAULT_RUN_GLOBAL
const timeoutOf = (options: SandboxOptions): number => options.timeoutMillis ?? DEFAULT_TIMEOUT_MILLIS

const liveModuleOption = (options: SandboxOptions): { readonly liveModule?: string } =>
  options.liveModule === undefined ? {} : { liveModule: options.liveModule }

const bundleOptionsOf = (options: SandboxOptions): BundleOptions => ({
  entry: options.entry,
  conditions: conditionsOf(options),
  aliases: aliasesOf(options),
  define: defineOf(options),
  hostModules: hostModulesOf(options),
  ...liveModuleOption(options),
})

const runOptionsOf = (options: SandboxOptions): SandboxRunOptions => ({
  runGlobal: runGlobalOf(options),
  timeoutMillis: timeoutOf(options),
})

const program = (options: SandboxOptions): Effect.Effect<SandboxResult, SandboxError> =>
  Effect.gen(function*() {
    const started = yield* Clock.currentTimeMillis
    const bundled = yield* bundle(bundleOptionsOf(options))
    const bundleMillis = (yield* Clock.currentTimeMillis) - started
    const ran = yield* runBundle(bundled.code, runOptionsOf(options))
    return {
      entry: options.entry,
      bundleBytes: bundled.bytes,
      bundleMillis,
      loadMillis: ran.loadMillis,
      runMillis: ran.runMillis,
      value: ran.value,
    }
  }).pipe(Effect.provide(NodeFileSystem.layer))

export const runSandbox = async (options: SandboxOptions): Promise<SandboxResult> => Effect.runPromise(program(options))

export { SandboxError }
export type { Opaque, SandboxAlias }
