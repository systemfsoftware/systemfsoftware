import { dirname, resolve } from '@std/path'
import type { CommandRunner } from './command.ts'

async function gitRevParse(
  worktreeRoot: string,
  arg: string,
  run: CommandRunner,
): Promise<string> {
  const { code, stdout, stderr } = await run('git', {
    args: ['rev-parse', arg],
    cwd: worktreeRoot,
    stdout: 'piped',
    stderr: 'piped',
  })
  if (code !== 0) {
    const msg = new TextDecoder().decode(stderr).trim()
    throw new Error(`git rev-parse ${arg} failed in ${worktreeRoot}: ${msg}`)
  }
  return new TextDecoder().decode(stdout).trim()
}

export async function getGitDir(worktreeRoot: string, run: CommandRunner): Promise<string> {
  return await gitRevParse(worktreeRoot, '--git-dir', run)
}

export async function getGitCommonDir(worktreeRoot: string, run: CommandRunner): Promise<string> {
  return await gitRevParse(worktreeRoot, '--git-common-dir', run)
}

/** Returns primary repo path if worktreeRoot is a worktree, else null. */
export async function resolvePrimaryRepo(
  worktreeRoot: string,
  run: CommandRunner,
): Promise<string | null> {
  const gitDir = await getGitDir(worktreeRoot, run)
  const gitCommonDir = await getGitCommonDir(worktreeRoot, run)
  if (gitDir === gitCommonDir) return null
  const absCommon = gitCommonDir.startsWith('/')
    ? gitCommonDir
    : resolve(worktreeRoot, gitCommonDir)
  return dirname(absCommon)
}

export async function runGit(
  args: string[],
  cwd: string,
  run: CommandRunner,
): Promise<{ code: number }> {
  const { code } = await run('git', { args, cwd, stdout: 'null', stderr: 'null' })
  return { code }
}
