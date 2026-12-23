#!/usr/bin/env -S deno run --allow-read --allow-run
import { exists } from '@std/fs'
import { type CommandResult, type CommandRunner, createCommandRunner } from './lib/command.ts'

type Manager = { check: string; cmd: string[] }

async function pickManager(worktreePath: string): Promise<Manager | null> {
  if (await exists(`${worktreePath}/pnpm-lock.yaml`)) {
    return { check: 'pnpm-lock.yaml', cmd: ['corepack', 'pnpm', 'install', '--frozen-lockfile'] }
  }
  if (await exists(`${worktreePath}/package-lock.json`)) {
    return { check: 'package-lock.json', cmd: ['npm', 'ci'] }
  }
  if (await exists(`${worktreePath}/yarn.lock`)) {
    return { check: 'yarn.lock', cmd: ['yarn', 'install', '--frozen-lockfile'] }
  }
  if (await exists(`${worktreePath}/bun.lock`)) {
    return { check: 'bun.lock', cmd: ['bun', 'install', '--frozen-lockfile'] }
  }
  if (await exists(`${worktreePath}/Cargo.toml`)) {
    return { check: 'Cargo.toml', cmd: ['cargo', 'build'] }
  }
  if (await exists(`${worktreePath}/go.mod`)) {
    return { check: 'go.mod', cmd: ['go', 'mod', 'download'] }
  }
  if (await exists(`${worktreePath}/Gemfile`)) {
    return { check: 'Gemfile', cmd: ['bundle', 'install'] }
  }
  if (
    (await exists(`${worktreePath}/pyproject.toml`)) ||
    (await exists(`${worktreePath}/requirements.txt`))
  ) {
    return { check: 'pyproject/requirements', cmd: ['pip-install'] }
  }
  return null
}

async function declaredInstallArgs(worktreePath: string): Promise<string[]> {
  const pkgPath = `${worktreePath}/package.json`
  if (!(await exists(pkgPath))) return []
  const pkg = JSON.parse(await Deno.readTextFile(pkgPath))
  const args = pkg?.worktrunk?.installArgs
  return Array.isArray(args) ? args.map(String) : []
}

const decoder = new TextDecoder()

function failed(label: string, result: CommandResult, log: (line: string) => void): number {
  const output = [decoder.decode(result.stderr), decoder.decode(result.stdout)].map((text) => text.trim())
    .filter((text) => text !== '').join('\n')
  log(`install-deps: ${label} exited ${result.code}${output === '' ? '' : `:\n${output}`}`)
  return result.code
}

export async function installDeps(
  worktreePath: string,
  run: CommandRunner,
  log: (line: string) => void = console.error,
): Promise<number> {
  console.log('install-deps: installing dependencies in worktree...')
  const mgr = await pickManager(worktreePath)
  if (!mgr) {
    console.log('install-deps: no recognized package manager, skipping')
    console.log('install-deps: done')
    return 0
  }
  if (mgr.cmd[0] === 'pip-install') {
    const install = await run('pip', { args: ['install', '-e', '.'], cwd: worktreePath })
    if (install.code !== 0) {
      const requirements = await run('pip', {
        args: ['install', '-r', 'requirements.txt'],
        cwd: worktreePath,
      })
      if (requirements.code !== 0) return failed('pip install', requirements, log)
    }
    console.log('install-deps: done')
    return 0
  }
  const extra = await declaredInstallArgs(worktreePath)
  const args = [...mgr.cmd.slice(1), ...extra]
  const install = await run(mgr.cmd[0], { args, cwd: worktreePath })
  if (install.code !== 0) return failed([mgr.cmd[0], ...args].join(' '), install, log)
  console.log('install-deps: done')
  return 0
}

if (import.meta.main) {
  const p = Deno.args[0]
  if (!p) {
    console.error('worktree_path required')
    Deno.exit(1)
  }
  const run = createCommandRunner()
  Deno.exit(await installDeps(p!, run))
}
