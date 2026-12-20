import { Effect, Match } from 'effect'
import { toRootedDirectoryPath, toRootedFilePath } from 'tsrs/path'
import type { Plugin } from 'vite'
import { compileProject, type CompileProjectOptions } from './Compiler.js'
import type { Compiled, CompilerDiagnostic, CompileResult } from './Manifest.schema.js'

export interface CellCompilerViteOptions extends CompileProjectOptions {
  readonly onResult?: ((result: CompileResult) => void) | undefined
}

const diagnosticPath = (diagnostic: CompilerDiagnostic): string => diagnostic.filePath ?? '<project>'
const diagnosticStart = (diagnostic: CompilerDiagnostic): string =>
  diagnostic.start === undefined ? '' : `:${diagnostic.start}`
const formatDiagnostic = (diagnostic: CompilerDiagnostic): string =>
  [
      diagnostic.root !== undefined,
      diagnostic.rule !== undefined,
      diagnostic.chain !== undefined,
      diagnostic.span !== undefined,
      diagnostic.replacement !== undefined,
    ].every(Boolean)
    ? diagnostic.message
    : `${diagnosticPath(diagnostic)}${diagnosticStart(diagnostic)}: ${diagnostic.message}`

const failedDiagnostics = (result: CompileResult): ReadonlyArray<CompilerDiagnostic> | undefined =>
  Match.value(result).pipe(
    Match.tag('Failed', (failed) => failed.diagnostics),
    Match.tag('Compiled', () => undefined),
    Match.exhaustive,
  )

const notify = (options: CellCompilerViteOptions, result: CompileResult): void => {
  options.onResult?.(result)
}

const errorText = (cause: Error): string => cause.stack ?? cause.message

export const cellCompiler = (options: CellCompilerViteOptions): Plugin => {
  const tsconfigPath = toRootedFilePath(options.tsconfigPath, undefined)
  const root = toRootedDirectoryPath(tsconfigPath.slice(0, tsconfigPath.lastIndexOf('/')), undefined)
  const rooted = (filePath: string) => toRootedFilePath(filePath, root)
  const watchPaths = (result: CompileResult, previous: ReadonlySet<string>): ReadonlySet<string> =>
    Match.value(result).pipe(
      Match.tag('Compiled', (compiled) => new Set(compiled.manifest.watchPaths.map(rooted))),
      Match.tag('Failed', (failed) =>
        new Set([
          tsconfigPath,
          ...previous,
          ...failed.diagnostics.flatMap((diagnostic) =>
            diagnostic.filePath === undefined ? [] : [rooted(diagnostic.filePath)]
          ),
        ])),
      Match.exhaustive,
    )
  const compiledCache = new Map<string, Compiled>()
  let trackedWatchPaths: ReadonlySet<string> = new Set([tsconfigPath])
  let generation = 0
  const throwFailed = (result: CompileResult): void => {
    const diagnostics = failedDiagnostics(result)
    if (diagnostics !== undefined) throw new Error(diagnostics.map(formatDiagnostic).join('\n'))
  }
  const publish = (result: CompileResult): void => {
    notify(options, result)
    trackedWatchPaths = watchPaths(result, trackedWatchPaths)
  }
  const publishOrThrow = (result: CompileResult): void => {
    publish(result)
    throwFailed(result)
  }
  const consumeResult = (result: CompileResult, consume: (result: CompileResult) => void): void => {
    const current = Match.value(result).pipe(
      Match.tag('Compiled', (compiled) => {
        const cached = compiledCache.get(compiled.manifest.inputHash)
        if (cached !== undefined) return cached
        compiledCache.clear()
        compiledCache.set(compiled.manifest.inputHash, compiled)
        return compiled
      }),
      Match.tag('Failed', (failed) => {
        compiledCache.clear()
        return failed
      }),
      Match.exhaustive,
    )
    if (current !== result) return
    consume(current)
  }
  const execute = (consume: (result: CompileResult) => void): Promise<void> => {
    const { onResult: _onResult, ...compilerOptions } = options
    const currentGeneration = ++generation
    return Effect.runPromise(compileProject(compilerOptions)).then((result) => {
      if (currentGeneration !== generation) return
      consumeResult(result, consume)
    })
  }
  const run = (): Promise<void> => execute(publishOrThrow)
  let initial: Promise<void> | undefined
  const runInitial = (): Promise<void> => {
    initial ??= run()
    return initial
  }
  return {
    name: '@systemfsoftware/cell-compiler',
    configureServer: (server) => {
      const watchTargets = (): ReadonlyArray<string> =>
        [...trackedWatchPaths].flatMap((path) => [path, path.slice(0, path.lastIndexOf('/'))])
      const publishWatched = (result: CompileResult): void => {
        publish(result)
        server.watcher.add(watchTargets())
      }
      const runWatch = (): Promise<void> =>
        execute((result) => {
          publishWatched(result)
          const diagnostics = failedDiagnostics(result)
          if (diagnostics !== undefined) {
            server.config.logger.error(diagnostics.map(formatDiagnostic).join('\n'))
          }
        })
      server.watcher.add([tsconfigPath, root])
      const onChange = (file: string): void => {
        if (trackedWatchPaths.has(rooted(file))) {
          void runWatch().catch((cause: Error) => {
            server.config.logger.error(errorText(cause))
          })
        }
      }
      server.watcher.on('change', onChange)
      server.watcher.on('add', onChange)
      server.watcher.on('unlink', onChange)
      server.watcher.once('close', () => {
        server.watcher.off('change', onChange)
        server.watcher.off('add', onChange)
        server.watcher.off('unlink', onChange)
      })
      initial ??= execute((result) => {
        publishWatched(result)
        throwFailed(result)
      })
      return initial
    },
    buildStart: runInitial,
  }
}
