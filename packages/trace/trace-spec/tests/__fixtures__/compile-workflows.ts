import { compileProject, CompilerManifest, Failed } from '@systemfsoftware/cell-compiler'
import { Effect, Result, Schema } from 'effect'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'

const root = process.cwd()
const result = await Effect.runPromise(compileProject({ tsconfigPath: resolve('tsconfig.workflows.json') }))
if (Schema.is(Failed)(result)) {
  throw new Error(result.diagnostics.map((diagnostic) => diagnostic.message).join('\n'))
}
await mkdir(root, { recursive: true })
for (const artifact of result.artifacts) {
  const path = resolve(root, artifact.path)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, artifact.text)
  if (artifact.sourcePath === undefined) continue
  const source = relative(dirname(path), resolve(artifact.sourcePath)).replaceAll('.ts', '.js')
  await writeFile(
    `${path.slice(0, -'.js'.length)}.d.ts`,
    `export * from '${source.startsWith('.') ? source : `./${source}`}'\n`,
  )
}
const manifestJson = Result.getOrThrow(
  Schema.encodeUnknownResult(Schema.fromJsonString(CompilerManifest, { space: 2 }))(result.manifest),
)
await writeFile(resolve(root, 'artifacts/workflows/manifest.json'), `${manifestJson}\n`)
