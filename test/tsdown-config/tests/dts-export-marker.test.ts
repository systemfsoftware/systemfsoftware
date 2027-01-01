import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'tsdown'
import { expect, it } from 'vitest'

import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { stagedDeclarations } from '@systemfsoftware/tsdown-config/staged-declarations'

const EXPORT_THAT_NAMES_AN_UNEXPORTED_TYPE = `export interface Result {
  ok: boolean
}

interface Options {
  value: string
}

export function f(options: Options): Result {
  return { ok: options.value.length > 0 }
}
`

const FIXTURE_TSCONFIG = JSON.stringify({
  compilerOptions: {
    target: 'esnext',
    module: 'esnext',
    moduleResolution: 'bundler',
    strict: true,
    declaration: true,
    skipLibCheck: true,
  },
})

const FIXTURE_PACKAGE_JSON = JSON.stringify({
  name: 'dts-export-marker-fixture',
  version: '0.0.0',
  type: 'module',
  exports: { '.': { types: './dist/index.d.ts', default: './dist/index.mjs' } },
})

const API_EXTRACTOR = fileURLToPath(new URL('../node_modules/.bin/api-extractor', import.meta.url))

interface BuiltEntry {
  readonly declaration: string
  readonly exitCode: number | null
  readonly complaint: string
}

const buildEntry = async (): Promise<BuiltEntry> => {
  const projectFolder = await mkdtemp(join(tmpdir(), 'tsdown-config-dts-marker-'))
  try {
    await writeFile(join(projectFolder, 'index.ts'), EXPORT_THAT_NAMES_AN_UNEXPORTED_TYPE)
    await writeFile(join(projectFolder, 'tsconfig.json'), FIXTURE_TSCONFIG)
    await writeFile(join(projectFolder, 'package.json'), FIXTURE_PACKAGE_JSON)
    const [, declarations] = stagedDeclarations({
      ...quietBuild,
      cwd: projectFolder,
      entry: ['index.ts'],
      format: 'esm',
      platform: 'node',
      tsconfig: 'tsconfig.json',
      outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
    })
    await build({ ...declarations, config: false })
    const declaration = await readFile(join(projectFolder, 'temp', 'declarations', 'index.d.ts'), 'utf8')
    const { status: exitCode, stderr } = spawnSync(API_EXTRACTOR, ['update', '--declarations', 'temp/declarations'], {
      cwd: projectFolder,
      encoding: 'utf8',
    })
    return { declaration, exitCode, complaint: stderr.trim() }
  } finally {
    await rm(projectFolder, { recursive: true, force: true })
  }
}

it('Should_KeepAnUnexportedLocalPrivate_When_TheEntryCarriesNoExportList', { timeout: 120_000 }, async () => {
  const built = await buildEntry()
  expect(built.declaration).toContain('export {}')
  expect(built.exitCode).toBe(1)
  expect(built.complaint.split('\n')).toEqual([
    expect.stringContaining('mentions "Options". Export "Options" from the entry point.'),
  ])
})
