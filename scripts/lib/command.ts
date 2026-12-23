export type CommandStdio = 'inherit' | 'null' | 'piped'

export type CommandOptions = {
  args?: string[]
  cwd?: string
  stdout?: CommandStdio
  stderr?: CommandStdio
}

export type CommandResult = {
  code: number
  stdout: Uint8Array
  stderr: Uint8Array
}

export type CommandRunner = (
  program: string,
  options?: CommandOptions,
) => Promise<CommandResult>

/** Reads only the named variables, so a hook needs `--allow-env=<names>` and never the whole environment. */
export function readEnv(names: readonly string[]): Record<string, string> {
  const env: Record<string, string> = {}
  for (const name of names) {
    const value = Deno.env.get(name)
    if (value !== undefined) env[name] = value
  }
  return env
}

/**
 * With `env`, a child process gets exactly those variables. That works under a scoped `--allow-run=<program>` even when
 * the shell exports `LD_*` or `DYLD_*`, which Deno otherwise refuses to pass on.
 * Without `env`, the child inherits the environment and this process never reads it.
 */
export function createCommandRunner(env?: Readonly<Record<string, string>>): CommandRunner {
  const environment = env === undefined ? {} : { env: { ...env }, clearEnv: true }
  return async (program, options = {}) => {
    const output = await new Deno.Command(program, { ...options, ...environment }).output()
    const pipedStdout = options.stdout !== 'null' && options.stdout !== 'inherit'
    const pipedStderr = options.stderr !== 'null' && options.stderr !== 'inherit'
    return {
      code: output.code,
      stdout: pipedStdout ? output.stdout : new Uint8Array(),
      stderr: pipedStderr ? output.stderr : new Uint8Array(),
    }
  }
}
