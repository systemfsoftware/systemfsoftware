import type { TestProjectConfiguration, TestProjectInlineConfiguration, ViteUserConfig } from 'vitest/config'

type AgentScopeTier = 'unit' | 'ci-only'

type WithoutProjects<Config> = Omit<NonNullable<Config>, 'projects'>

type AgentScopedTestConfig = WithoutProjects<ViteUserConfig['test']> & {
  readonly tier?: AgentScopeTier
  readonly projects?: ReadonlyArray<TestProjectConfiguration | AgentScopedProject>
}

type AgentScopedProject = Omit<TestProjectInlineConfiguration, 'test'> & {
  readonly test?: WithoutProjects<TestProjectInlineConfiguration['test']> & {
    readonly tier?: AgentScopeTier
  }
}

type AgentScopedUserConfig = Omit<ViteUserConfig, 'test'> & {
  readonly test?: AgentScopedTestConfig
}

declare const sourceResolveConditions: ViteUserConfig
declare const sharedConfig: ViteUserConfig
declare const isCI: boolean
declare const defineConfig: (config: AgentScopedUserConfig) => Promise<ViteUserConfig>

export { defineConfig, isCI, sharedConfig, sourceResolveConditions }
export type { AgentScopedProject, AgentScopedTestConfig, AgentScopedUserConfig, AgentScopeTier, ViteUserConfig }
