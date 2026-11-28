// Picks the workspace packages whose engines.node admits one Node line. The grammar is the one the
// node-runtime-needs-engines lint rule accepts: `^M.m.p` or `>=M.m.p` clauses joined by `||`. Anything else,
// and a selected package with no test script, fails the job by name rather than letting it pass on nothing.
import { appendFileSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const line = Number(process.env.LINE)
const suiteLine = process.env.SUITE_LINE ?? ''
const output = process.env.GITHUB_OUTPUT
const fail = (message) => {
  console.log(`::error::node-lines: ${message}`)
  process.exit(1)
}
if (!Number.isInteger(line) || line <= 0) fail(`line must be a Node major, got '${process.env.LINE}'`)

const CLAUSE = /^(\^|>=)(\d+)\.(\d+)\.(\d+)$/u
const admittingClause = (range) => {
  const clauses = range.split('||').map((text) => CLAUSE.exec(text.trim()))
  if (clauses.length === 0 || clauses.some((match) => match === null)) return undefined
  const found = clauses.find((match) => (match[1] === '^' ? Number(match[2]) === line : Number(match[2]) <= line))
  if (found === undefined) return null
  // A `>=M` clause below this line admits it from the line's first release.
  return Number(found[2]) === line ? `${found[2]}.${found[3]}.${found[4]}` : `${line}.0.0`
}

const patterns = readFileSync('pnpm-workspace.yaml', 'utf8')
  .split('\n')
  .map((text) => /^\s*-\s*['"]?([^'"#]+?)['"]?\s*$/u.exec(text)?.[1])
  .filter((pattern) => pattern !== undefined && !pattern.startsWith('!'))
const manifests = patterns.flatMap((pattern) =>
  globSync(join(pattern, 'package.json'), { exclude: ['**/node_modules/**'] })
)
if (patterns.length === 0) fail('pnpm-workspace.yaml lists no package globs as a block list')
if (manifests.length === 0) fail(`no package.json matches the workspace globs ${patterns.join(', ')}`)

const selected = []
for (const manifest of [...new Set(manifests)].sort()) {
  const pkg = JSON.parse(readFileSync(manifest, 'utf8'))
  const range = pkg.engines?.node
  if (typeof range !== 'string' || range.trim() === '') continue
  const floor = admittingClause(range)
  if (floor === undefined) {
    fail(`${pkg.name} (${manifest}) declares engines.node "${range}", outside ^M.m.p / >=M.m.p clauses joined by ||`)
  }
  if (floor === null) continue
  if (typeof pkg.scripts?.test !== 'string') {
    fail(`${pkg.name} (${manifest}) admits Node ${line} but has no test script, so its line job would run nothing`)
  }
  selected.push({ name: pkg.name, floor })
}

const skip = String(line) === suiteLine || selected.length === 0
console.log(
  skip
    ? `Node ${line}: skipped (${selected.length === 0 ? 'no package admits it' : 'the suite already ran on it'})`
    : `Node ${line}: ${selected.map((p) => p.name).join(', ')}`,
)
appendFileSync(output, `skip=${skip}\n`)
appendFileSync(output, `filters=${selected.map((p) => `--filter=${p.name}`).join(' ')}\n`)
appendFileSync(output, `floors<<FLOORS\n${selected.map((p) => `${p.name} ${p.floor}`).join('\n')}\nFLOORS\n`)
