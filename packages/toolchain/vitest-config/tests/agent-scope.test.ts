import { expect, it } from 'vitest'

import { createAgentScopeGlobalSetup } from '../lib/agent-scope-global-setup.js'
import { coverageGaps, gateRefusal, isAgentRun, scopeRefusal } from '../lib/agent-scope.js'

const changed = { known: true, paths: ['packages/a/src/index.ts'] }
const unchanged = { known: true, paths: [] }
const unknown = { known: false, cause: 'fatal: Not a valid object name origin/main' }

it('treats an AGENT run outside GitHub Actions as an agent run', () => {
  expect(isAgentRun({ AGENT: '1' })).toBe(true)
  expect(isAgentRun({ CLAUDECODE: '1' })).toBe(true)
  expect(isAgentRun({ AGENT: '1', GITHUB_ACTIONS: '1' })).toBe(true)
})

it('never treats a CI run, or an empty marker, as an agent run', () => {
  expect(isAgentRun({ AGENT: '1', GITHUB_ACTIONS: 'true' })).toBe(false)
  expect(isAgentRun({ AGENT: '' })).toBe(false)
  expect(isAgentRun({})).toBe(false)
})

it('refuses an unchanged unit block for an agent', () => {
  expect(scopeRefusal({
    isAgent: true,
    tier: 'unit',
    packageDir: 'packages/a',
    packageName: '@scope/a',
    changed: unchanged,
  })).toMatch(/no change against origin\/main/u)
})

it('allows a changed unit block for an agent', () => {
  expect(scopeRefusal({
    isAgent: true,
    tier: 'unit',
    packageDir: 'packages/a',
    packageName: '@scope/a',
    changed,
  })).toBeNull()
})

it('refuses a ci-only block for an agent even when the package changed', () => {
  expect(scopeRefusal({
    isAgent: true,
    tier: 'ci-only',
    packageDir: 'packages/a',
    packageName: '@scope/a',
    changed,
  })).toMatch(/push and let CI run it/iu)
})

it('refuses when the merge-base is unknown instead of failing open', () => {
  expect(scopeRefusal({
    isAgent: true,
    tier: 'unit',
    packageDir: 'packages/a',
    packageName: '@scope/a',
    changed: unknown,
  })).toMatch(/git fetch origin main/u)
})

it('never refuses a run that is not an agent', () => {
  expect(scopeRefusal({
    isAgent: false,
    tier: 'ci-only',
    packageDir: 'packages/a',
    packageName: '@scope/a',
    changed: unknown,
  })).toBeNull()
})

it('counts a change in a sibling directory with the package name as a prefix as unrelated', () => {
  expect(scopeRefusal({
    isAgent: true,
    tier: 'unit',
    packageDir: 'packages/a',
    packageName: '@scope/a',
    changed: { known: true, paths: ['packages/ab/src/index.ts'] },
  })).toMatch(/no change against origin\/main/u)
})

it('refuses a root gate for an agent and names the command its consumer gives', () => {
  const refusal = gateRefusal({ isAgent: true, gate: 'gate:local', instead: 'just test-one <package>' })
  expect(refusal).toMatch(/gate:local/u)
  expect(refusal).toMatch(/`just test-one <package>`/u)
  expect(refusal).toMatch(/CI/u)
  expect(gateRefusal({ isAgent: false, gate: 'gate:local' })).toBeNull()
})

it('names no package manager or task runner when the consumer gives no command', () => {
  const refusal = gateRefusal({ isAgent: true, gate: 'test' }) ?? ''
  expect(refusal).toMatch(/Run test for only the package you changed/u)
  expect(refusal).not.toMatch(/\b(pnpm|npm|yarn|bun|turbo|nx)\b/u)
})

it('names each package whose test script runs vitest without this package defineConfig', () => {
  expect(coverageGaps([
    {
      name: '@scope/covered',
      testScript: 'vitest run',
      configText: "import { defineConfig } from '@systemfsoftware/vitest-config'\nexport default defineConfig({})",
    },
    {
      name: '@scope/uncovered',
      testScript: 'vitest run',
      configText: "import { defineConfig } from 'vitest/config'\nexport default defineConfig({})",
    },
    { name: '@scope/no-tests', testScript: 'tsc -b', configText: undefined },
    { name: '@scope/script-noise', testScript: 'node tests/run.js', configText: undefined },
  ])).toEqual(['@scope/uncovered'])
})

const fakeGit =
  (responses: Readonly<Record<string, string>>) => (_cwd: string, args: ReadonlyArray<string>): string => {
    const answer = responses[args.join(' ')]
    if (answer === undefined) {
      throw Object.assign(new Error(`git ${args.join(' ')} failed`), {
        stderr: `fatal: ${args.join(' ')}`,
      })
    }
    return answer
  }

const detached = 'rev-parse --show-toplevel'
const base = 'merge-base HEAD origin/main'
const committed = 'diff --name-only main HEAD'
const clean = {
  'diff --name-only --cached': '',
  'diff --name-only': '',
  'ls-files --full-name --others --exclude-standard': '',
}

it('drives the shell to a refusal for an unchanged agent package', async () => {
  const setup = createAgentScopeGlobalSetup('unit', {
    env: { AGENT: '1' },
    packageName: () => '@scope/a',
    run: fakeGit({ ...clean, [detached]: '/repo\n', [base]: 'main\n', [committed]: '' }),
  })
  await expect(setup({ config: { root: '/repo/packages/a' } })).rejects.toThrow(
    /no change against origin\/main/u,
  )
})

it('drives the shell to a refusal when git cannot compute the merge-base', async () => {
  const setup = createAgentScopeGlobalSetup('unit', {
    env: { AGENT: '1' },
    packageName: () => '@scope/a',
    run: fakeGit({ [detached]: '/repo\n' }),
  })
  await expect(setup({ config: { root: '/repo/packages/a' } })).rejects.toThrow(
    /git fetch origin main/u,
  )
})

it('lets the shell run a changed package for an agent', async () => {
  const setup = createAgentScopeGlobalSetup('unit', {
    env: { AGENT: '1' },
    packageName: () => '@scope/a',
    run: fakeGit({
      ...clean,
      [detached]: '/repo\n',
      [base]: 'main\n',
      [committed]: 'packages/a/src/index.ts\n',
    }),
  })
  await expect(setup({ config: { root: '/repo/packages/a' } })).resolves.toBeUndefined()
})

it('counts an untracked file in the package as a change for an agent', async () => {
  const untrackedBelowRoot = {
    ...clean,
    [detached]: '/repo\n',
    [base]: 'main\n',
    [committed]: '',
    'ls-files --full-name --others --exclude-standard': 'packages/a/new-untracked.ts\n',
    'ls-files --others --exclude-standard': 'new-untracked.ts\n',
  }
  const setup = createAgentScopeGlobalSetup('unit', {
    env: { AGENT: '1' },
    packageName: () => '@scope/a',
    run: fakeGit(untrackedBelowRoot),
  })
  await expect(setup({ config: { root: '/repo/packages/a' } })).resolves.toBeUndefined()
})

it('lets the shell run in CI even when the merge-base is unknown', async () => {
  const setup = createAgentScopeGlobalSetup('unit', {
    env: { AGENT: '1', GITHUB_ACTIONS: 'true' },
    packageName: () => '@scope/a',
    run: fakeGit({}),
  })
  await expect(setup({ config: { root: '/repo/packages/a' } })).resolves.toBeUndefined()
})
