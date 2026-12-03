import type { TestProject } from 'vitest/node'

declare const globalSetup: (project: TestProject) => Promise<void>

export default globalSetup
