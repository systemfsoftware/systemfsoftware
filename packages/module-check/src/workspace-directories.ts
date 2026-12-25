import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isFile } from './is-file.js'

const listDirectory = (directory: string) => {
  try {
    return readdirSync(directory, { withFileTypes: true, encoding: 'utf8' })
  } catch {
    return undefined
  }
}

const workspacePatternsOf = (workspaceRoot: string): readonly string[] => {
  let text: string
  try {
    text = readFileSync(join(workspaceRoot, 'pnpm-workspace.yaml'), 'utf8')
  } catch {
    return []
  }
  const lines = text.split('\n')
  const start = lines.findIndex((line) => /^packages\s*:/.test(line))
  if (start < 0) return []
  const patterns: string[] = []
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    if (!/^\s/.test(line)) break
    const match = /^\s*-\s*(.+?)\s*$/.exec(line)
    if (match === null) continue
    let value = match[1] ?? ''
    if (
      (value.startsWith("'") && value.endsWith("'")) ||
      (value.startsWith('"') && value.endsWith('"'))
    ) value = value.slice(1, -1)
    if (value === '' || value.startsWith('!')) continue
    patterns.push(value)
  }
  return patterns
}

const segmentMatcher = (segment: string): RegExp =>
  new RegExp(`^${segment.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*')}$`)

/** Every directory `pnpm-workspace.yaml` lists as a package. */
export const workspaceDirectoriesOf = (workspaceRoot: string): readonly string[] => {
  const directories = new Set<string>()
  for (const pattern of workspacePatternsOf(workspaceRoot)) {
    const segments = pattern.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '').split('/').filter((part) =>
      part !== '' && part !== '.'
    )
    const walkPattern = (base: string, index: number): readonly string[] => {
      if (index >= segments.length) return [base]
      const segment = segments[index] ?? ''
      if (!segment.includes('*')) return walkPattern(join(base, segment), index + 1)
      const regex = segmentMatcher(segment)
      const entries = listDirectory(base)
      if (entries === undefined) return []
      const found: string[] = []
      for (const entry of entries) {
        if (!entry.isDirectory() || !regex.test(entry.name)) continue
        found.push(...walkPattern(join(base, entry.name), index + 1))
      }
      return found
    }
    for (const directory of walkPattern(workspaceRoot, 0)) {
      if (isFile(join(directory, 'package.json'))) directories.add(resolve(directory))
    }
  }
  return [...directories]
}
