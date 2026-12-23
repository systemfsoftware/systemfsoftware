#!/usr/bin/env -S deno run --allow-read --allow-run
import { exists } from '@std/fs'
import { type CommandRunner, createCommandRunner } from './lib/command.ts'

type BuildCommand = { program: string; args: string[] }

async function pickBuildCommand(worktreePath: string): Promise<BuildCommand | null> {
  if (await exists(`${worktreePath}/pnpm-lock.yaml`)) {
    return { program: 'corepack', args: ['pnpm', 'build'] }
  }
  if (await exists(`${worktreePath}/package-lock.json`)) {
    return { program: 'npm', args: ['run', 'build'] }
  }
  if (await exists(`${worktreePath}/yarn.lock`)) {
    return { program: 'yarn', args: ['build'] }
  }
  if (await exists(`${worktreePath}/bun.lock`)) {
    return { program: 'bun', args: ['run', 'build'] }
  }
  if (await exists(`${worktreePath}/Cargo.toml`)) {
    return { program: 'cargo', args: ['build'] }
  }
  if (await exists(`${worktreePath}/go.mod`)) {
    return { program: 'go', args: ['build', './...'] }
  }
  return null
}

async function generateArtifacts(worktreePath: string, run: CommandRunner): Promise<void> {
  console.log('generate-artifacts: generating build artifacts...')
  const build = await pickBuildCommand(worktreePath)
  if (!build) {
    console.log('generate-artifacts: no recognized build system, skipping')
    console.log('generate-artifacts: done')
    return
  }
  const { code } = await run(build.program, { args: build.args, cwd: worktreePath })
  if (code !== 0) {
    console.error(`generate-artifacts: build exited ${code}`)
    Deno.exit(code)
  }
  console.log('generate-artifacts: done')
}

if (import.meta.main) {
  const p = Deno.args[0]
  if (!p) {
    console.error('worktree_path required')
    Deno.exit(1)
  }
  const run = createCommandRunner()
  await generateArtifacts(p!, run)
}
