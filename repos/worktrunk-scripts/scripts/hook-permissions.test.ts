import { assertEquals, assertStringIncludes } from '@std/assert'
import { fromFileUrl } from '@std/path'

const decoder = new TextDecoder()
const script = (name: string) => fromFileUrl(new URL(`./${name}`, import.meta.url))

async function runHookWithDeclaredPermissions(name: string, args: string[], env: Record<string, string> = {}) {
  const [shebang] = (await Deno.readTextFile(script(name))).split('\n')
  const permissions = shebang.split(' ').filter((word) => word.startsWith('--allow-'))
  const output = await new Deno.Command(Deno.execPath(), {
    args: ['run', '--no-prompt', ...permissions, script(name), ...args],
    env: { ...env, LD_FOR_BUILD: 'ld' },
  }).output()
  return { code: output.code, stdout: decoder.decode(output.stdout), stderr: decoder.decode(output.stderr) }
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const output = await new Deno.Command('git', { args, cwd }).output()
  assertEquals(output.code, 0, decoder.decode(output.stderr))
  return decoder.decode(output.stdout)
}

async function withRepo(body: (repo: string, root: string) => Promise<void>): Promise<void> {
  const root = await Deno.makeTempDir()
  try {
    const repo = `${root}/repo`
    await Deno.mkdir(repo)
    await git(repo, 'init', '-q')
    await body(repo, root)
  } finally {
    await Deno.remove(root, { recursive: true })
  }
}

Deno.test('git-only hooks run under their declared permissions when the shell exports a loader variable', async () => {
  await withRepo(async (repo, root) => {
    const worktree = `${root}/worktree`
    await git(
      repo,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'init',
    )
    await git(repo, 'worktree', 'add', '-q', worktree)
    for (const name of ['pre-start.ts', 'post-switch.ts', 'worktree-to-relative.ts']) {
      const { code, stderr } = await runHookWithDeclaredPermissions(name, [worktree])
      assertEquals(code, 0, `${name}: ${stderr}`)
    }
  })
})

Deno.test('pre-merge does not stage files the user ignores globally', async () => {
  await withRepo(async (repo, root) => {
    const home = `${root}/home`
    await Deno.mkdir(`${home}/.config/git`, { recursive: true })
    await Deno.writeTextFile(`${home}/.config/git/ignore`, 'private.txt\n')
    await Deno.writeTextFile(`${repo}/private.txt`, '')
    await Deno.writeTextFile(`${repo}/work.txt`, '')
    const { code, stderr } = await runHookWithDeclaredPermissions('pre-merge.ts', [repo], {
      HOME: home,
      XDG_CONFIG_HOME: `${home}/.config`,
    })
    assertEquals(code, 0, stderr)
    assertEquals(await git(repo, 'diff', '--cached', '--name-only'), 'work.txt\n')
  })
})

Deno.test('a package script still receives the shell environment', async () => {
  await withRepo(async (repo) => {
    await Deno.writeTextFile(`${repo}/package-lock.json`, '{}')
    await Deno.writeTextFile(`${repo}/package.json`, '{"scripts":{"show":"echo seen=$HOOK_PROBE"}}')
    const { code, stdout, stderr } = await runHookWithDeclaredPermissions('run-package-script.ts', [repo, 'show'], {
      HOOK_PROBE: 'yes',
    })
    assertEquals(code, 0, stderr)
    assertStringIncludes(stdout, 'seen=yes')
  })
})
