import { Effect, Match } from 'effect'
import type { Plugin } from 'vite'
import { compileProject, type CompileProjectOptions } from './Compiler.js'
import type { CompilerDiagnostic, CompileResult } from './Manifest.schema.js'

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

export const cellCompiler = (options: CellCompilerViteOptions): Plugin => {
  const run = (): Promise<void> => {
    const { onResult: _onResult, ...compilerOptions } = options
    return Effect.runPromise(compileProject(compilerOptions)).then((result) => {
      notify(options, result)
      const diagnostics = failedDiagnostics(result)
      if (diagnostics !== undefined) throw new Error(diagnostics.map(formatDiagnostic).join('\n'))
    })
  }
  return {
    name: '@systemfsoftware/cell-compiler',
    configureServer: run,
    buildStart: run,
    handleHotUpdate: run,
  }
}
