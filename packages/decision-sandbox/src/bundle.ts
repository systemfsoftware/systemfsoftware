import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as esbuild from 'esbuild'
import { HOST_EXPORT_NAMES } from './host-export-names.js'
import { SandboxError } from './sandbox-error.schema.js'

type Opaque<A = unknown> = A

export interface SandboxAlias {
  readonly module: string
  readonly path: string
}

export interface BundleOptions {
  readonly entry: string
  readonly conditions: ReadonlyArray<string>
  readonly aliases: ReadonlyArray<SandboxAlias>
  readonly define: Readonly<Record<string, string>>
  readonly hostModules: ReadonlyArray<string>
  readonly liveModule?: string
}

export interface Bundle {
  readonly code: string
  readonly bytes: number
  readonly dependencies: ReadonlyArray<string>
}

interface LiveSource {
  readonly path: string
  readonly contents: string
}

const BARE_BUILTINS: ReadonlyArray<string> = [
  'assert',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'domain',
  'events',
  'fs',
  'http',
  'http2',
  'https',
  'inspector',
  'module',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'repl',
  'stream',
  'string_decoder',
  'sys',
  'timers',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
]

const quoted = (text: string): string => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

const HOST_EXPORT_ARRAY = HOST_EXPORT_NAMES.map(quoted).join(', ')

const nodeStub = (moduleName: string): string => `
const moduleName = ${quoted(moduleName)}
const exportNames = [${HOST_EXPORT_ARRAY}]
const unavailable = (member) => {
  throw new Error('sandbox: ' + moduleName + (member === undefined ? '' : '.' + member) + ' is unavailable: the sandbox has no host capabilities')
}
const make = (member) => {
  const target = function () {}
  return new Proxy(target, {
    get(_target, property, receiver) {
      if (property === 'then') return undefined
      if (property === 'default') return make(member)
      if (property === Symbol.toStringTag) return 'Module'
      if (property === '__esModule') return true
      if (typeof property !== 'string') return Reflect.get(target, property, receiver)
      if (property === 'length' || property === 'name' || property === 'prototype') {
        return Reflect.get(target, property, receiver)
      }
      return make(member === undefined ? property : member + '.' + property)
    },
    ownKeys() { return [...new Set([...Object.getOwnPropertyNames(target), ...exportNames])] },
    getOwnPropertyDescriptor(_target, property) {
      const own = Reflect.getOwnPropertyDescriptor(target, property)
      if (own !== undefined) return own
      if (typeof property !== 'string') return undefined
      return { configurable: true, enumerable: true, value: make(member === undefined ? property : member + '.' + property) }
    },
    apply() { return unavailable(member) },
    construct() { return unavailable(member) },
    has() { return true },
  })
}
module.exports = make(undefined)
`

const resolvedAlias = (target: string | undefined): esbuild.OnResolveResult | undefined =>
  target === undefined ? undefined : { path: target }

const aliasPluginFor = (aliases: ReadonlyArray<SandboxAlias>): esbuild.Plugin => {
  const aliasesByModule = new Map(aliases.map((alias) => [alias.module, alias.path] as const))
  const resolveAlias = (path: string): esbuild.OnResolveResult | undefined => resolvedAlias(aliasesByModule.get(path))
  return {
    name: 'decision-sandbox-aliases',
    setup: (build) => {
      build.onResolve({ filter: /.*/ }, (args) => resolveAlias(args.path))
    },
  }
}

const hostModulePluginFor = (hostModules: ReadonlyArray<string>): esbuild.Plugin => {
  const known = new Set([...BARE_BUILTINS, ...hostModules])
  const isHostModule = (path: string): boolean => path.startsWith('node:') || known.has(path)
  const hostModuleStub = (path: string): esbuild.OnResolveResult | undefined =>
    isHostModule(path) ? { path, namespace: 'sandbox-node-builtin' } : undefined

  const resolveHostModule = (args: esbuild.OnResolveArgs): esbuild.OnResolveResult | undefined =>
    args.kind === 'entry-point' ? undefined : hostModuleStub(args.path)
  return {
    name: 'decision-sandbox-node-builtins',
    setup: (build) => {
      build.onResolve({ filter: /.*/ }, (args) => resolveHostModule(args))
      build.onLoad({ filter: /.*/, namespace: 'sandbox-node-builtin' }, (args) => ({
        contents: nodeStub(args.path.startsWith('node:') ? args.path : `node:${args.path}`),
        loader: 'js',
        resolveDir: '/',
      }))
    },
  }
}

const SCRIPT_FILES = /\.[cm]?[jt]sx?$/

interface LiveTransform {
  readonly path: string
  readonly contents: string
  readonly loader: 'ts' | 'tsx' | 'js' | 'jsx'
  readonly resolveDir: string
}

const LOADERS: ReadonlyMap<string, LiveTransform['loader']> = new Map([
  ['ts', 'ts'],
  ['tsx', 'tsx'],
  ['js', 'js'],
  ['jsx', 'jsx'],
])

const loaderOf = (path: string): LiveTransform['loader'] | undefined =>
  LOADERS.get(path.slice(path.lastIndexOf('.') + 1))

// The live module is transformed by its own pass on the host, before the bundle build, so the build's onLoad
// callback only serves the already-transformed contents.
const transformLive = async (live: LiveSource): Promise<LiveTransform> => {
  const loader = loaderOf(live.path)
  if (loader === undefined) throw new SandboxError({ detail: `the live module ${live.path} has no script loader` })
  const transformed = await esbuild.transform(live.contents, {
    loader,
    format: 'esm',
    target: 'es2022',
    sourcefile: live.path,
    define: { 'import.meta.vitest': 'true' },
  })
  return { path: live.path, contents: transformed.code, loader: 'js', resolveDir: dirOf(live.path) }
}

// Only the module a run takes as its subject has a live in-source block, matching the test runner: every
// imported module sees `import.meta.vitest === undefined`.
const liveModulePluginFor = (live: LiveTransform | undefined): esbuild.Plugin => {
  const sources = new Map<string, LiveTransform>(live === undefined ? [] : [[live.path, live]])
  return {
    name: 'decision-sandbox-live-module',
    setup: (build) => {
      build.onLoad({ filter: SCRIPT_FILES }, (args) => {
        const transformable = sources.get(args.path)
        return transformable === undefined
          ? undefined
          : { contents: transformable.contents, loader: 'js', resolveDir: transformable.resolveDir }
      })
    },
  }
}

const dirOf = (file: string): string => file.slice(0, file.lastIndexOf('/'))

const buildOnce = async (options: BundleOptions, live: LiveSource | undefined): Promise<esbuild.BuildResult> => {
  const transformed = live === undefined ? await Promise.resolve(undefined) : await transformLive(live)
  return esbuild.build({
    stdin: {
      contents: `import ${quoted(options.entry)};`,
      loader: 'ts',
      resolveDir: dirOf(options.entry),
      sourcefile: 'decision-sandbox-entry.ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    supported: { 'class-field': false },
    conditions: [...options.conditions],
    mainFields: ['module', 'main'],
    define: { 'import.meta.vitest': 'undefined', ...options.define },
    logLevel: 'silent',
    metafile: true,
    plugins: [
      aliasPluginFor(options.aliases),
      hostModulePluginFor(options.hostModules),
      liveModulePluginFor(transformed),
    ],
  })
}

const outputOf = (result: esbuild.BuildResult): esbuild.OutputFile | undefined => result.outputFiles?.at(0)

const metafileOf = (result: esbuild.BuildResult): esbuild.Metafile | undefined => result.metafile

const inputsOrEmpty = (
  metafile: esbuild.Metafile | undefined,
): Readonly<Record<string, esbuild.Metafile['inputs'][string]>> => metafile === undefined ? {} : metafile.inputs

const dependenciesOf = (result: esbuild.BuildResult): ReadonlyArray<string> =>
  Object.keys(inputsOrEmpty(metafileOf(result))).filter((path) => path !== 'decision-sandbox-entry.ts')

const bundleOf = (result: esbuild.BuildResult): Bundle => {
  const output = outputOf(result)
  if (output === undefined) throw new SandboxError({ detail: 'the bundle produced no output' })
  return { code: output.text, bytes: output.text.length, dependencies: dependenciesOf(result) }
}

const errorDetail = (error: Opaque): string => error instanceof Error ? error.message : 'the bundle failed'

const readFailure = (path: string, error: Opaque): SandboxError =>
  new SandboxError({ detail: `the live module ${path} could not be read: ${errorDetail(error)}` })

const liveSourceOf = (
  path: Option.Option<string>,
): Effect.Effect<Option.Option<LiveSource>, SandboxError, FileSystem.FileSystem> =>
  Option.match(path, {
    onNone: () => Effect.succeed(Option.none<LiveSource>()),
    onSome: (livePath) =>
      Effect.gen(function*() {
        const fs = yield* FileSystem.FileSystem
        const contents = yield* Effect.mapError(fs.readFileString(livePath), (error) => readFailure(livePath, error))
        return Option.some({ path: livePath, contents })
      }),
  })

const defineRefusal = (define: Readonly<Record<string, string>>): Effect.Effect<void, SandboxError> =>
  'import.meta.vitest' in define
    ? Effect.fail(
      new SandboxError({
        detail: 'pass `liveModule` instead of defining import.meta.vitest; the sandbox owns that flag',
      }),
    )
    : Effect.void

const build = (options: BundleOptions, live: LiveSource | undefined): Effect.Effect<Bundle, SandboxError> =>
  Effect.tryPromise({
    try: () => buildOnce(options, live).then(bundleOf),
    catch: (error) => new SandboxError({ detail: errorDetail(error) }),
  })

export const bundle = (options: BundleOptions): Effect.Effect<Bundle, SandboxError, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    yield* defineRefusal(options.define)
    const liveSource = yield* liveSourceOf(Option.fromUndefinedOr(options.liveModule))
    return yield* build(options, Option.getOrUndefined(liveSource))
  })
