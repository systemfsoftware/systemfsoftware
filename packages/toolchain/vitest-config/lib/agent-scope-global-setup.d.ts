import type { TestProject } from 'vitest/node'

type Tier = 'unit' | 'ci-only'
type GitRun = (cwd: string, args: ReadonlyArray<string>) => string
interface GlobalSetupDependencies {
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly packageName?: (packageDir: string) => string
  readonly run?: GitRun
}
type ChangeReport =
  | { readonly known: true; readonly root: string; readonly paths: ReadonlyArray<string> }
  | { readonly known: false; readonly cause: string }

declare const changedSinceOrigin: (packageDir: string, run?: GitRun) => ChangeReport
declare const createAgentScopeGlobalSetup: (
  tier: Tier,
  dependencies?: GlobalSetupDependencies,
) => (project: TestProject) => Promise<void>
declare const globalSetup: (project: TestProject) => Promise<void>

export { changedSinceOrigin, createAgentScopeGlobalSetup }
export type { ChangeReport, GitRun, GlobalSetupDependencies, Tier }
export default globalSetup
