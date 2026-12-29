import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const PACKAGE = new URL('../../', import.meta.url)
const LIBRARY = new URL('.', import.meta.resolve('@systemfsoftware/oxlint-config-recommended/package.json'))
const OXLINT = fileURLToPath(new URL('node_modules/.bin/oxlint', PACKAGE))

const fixtureRoot = (fixture: string): string =>
  fileURLToPath(new URL(fixture, fixture.startsWith('outside-src-fixture/') ? LIBRARY : PACKAGE))

export interface OxlintRun {
  readonly fixture: string
  readonly config: string
  readonly format: 'json' | 'unix'
  readonly path: string
}

export interface OxlintOutput {
  readonly stdout: string
  readonly stderr: string
}

const runs = new Map<string, Promise<OxlintOutput>>()

export const runOxlint = (run: OxlintRun): Promise<OxlintOutput> => {
  const { fixture, config, format, path } = run
  const key = `${fixture}|${config}|${format}|${path}`
  const cached = runs.get(key)
  if (cached !== undefined) return cached
  const { promise, resolve } = Promise.withResolvers<OxlintOutput>()
  execFile(
    OXLINT,
    ['-c', config, `--format=${format}`, path],
    { cwd: fixtureRoot(fixture) },
    (_error, stdout, stderr) => {
      resolve({ stdout, stderr })
    },
  )
  runs.set(key, promise)
  return promise
}

export interface Diagnostic {
  readonly code: string
  readonly severity: string
  readonly message: string
  readonly help?: string
}

interface Report {
  readonly diagnostics: readonly Diagnostic[]
}

export const lintDiagnostics = async (
  config: string,
  path: string,
  fixture = 'ui-state-fixture/',
): Promise<readonly Diagnostic[]> => {
  const { stdout, stderr } = await runOxlint({ fixture, config, format: 'json', path })
  const report: Report = await Promise.try(() => JSON.parse(stdout)).catch(() => {
    throw new Error(`oxlint printed no JSON report for ${path} with ${config}:\n${stdout}${stderr}`)
  })
  return report.diagnostics
}
