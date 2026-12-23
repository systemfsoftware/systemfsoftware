import { assertEquals, assertStringIncludes } from '@std/assert'
import { installDeps } from './install-deps.ts'
import type { CommandRunner } from './lib/command.ts'

const encoder = new TextEncoder()

Deno.test('a failed install prints the package manager error, not only its exit code', async () => {
  const worktree = await Deno.makeTempDir()
  await Deno.writeTextFile(`${worktree}/pnpm-lock.yaml`, '')
  const refusal = 'ERR_PNPM_STORE_DIR_RESOLVE_OPERATION_LOCK Permission denied (os error 13)'
  const run: CommandRunner = () =>
    Promise.resolve({ code: 1, stdout: new Uint8Array(), stderr: encoder.encode(refusal) })
  const lines: string[] = []
  const code = await installDeps(worktree, run, (line) => lines.push(line))
  assertEquals(code, 1)
  assertStringIncludes(lines.join('\n'), refusal)
  await Deno.remove(worktree, { recursive: true })
})

Deno.test('a successful install exits 0', async () => {
  const worktree = await Deno.makeTempDir()
  await Deno.writeTextFile(`${worktree}/pnpm-lock.yaml`, '')
  const run: CommandRunner = () => Promise.resolve({ code: 0, stdout: new Uint8Array(), stderr: new Uint8Array() })
  assertEquals(await installDeps(worktree, run, () => {}), 0)
  await Deno.remove(worktree, { recursive: true })
})
