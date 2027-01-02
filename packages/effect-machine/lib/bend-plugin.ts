import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const compile = (file: string): string => {
  const folder = mkdtempSync(join(tmpdir(), 'bend-'))
  try {
    const compiled = join(folder, 'compiled.mjs')
    execFileSync('bend', [file, '-o', compiled], { stdio: 'pipe' })
    return readFileSync(compiled, 'utf8')
  } finally {
    rmSync(folder, { recursive: true })
  }
}

/** Lets a module import a `.bend` file: the Bend compiler checks it and gives the module. */
export const bend = {
  name: 'bend',
  load: (id: string) => id.endsWith('.bend') ? { code: compile(id), moduleType: 'js' as const } : undefined,
}
