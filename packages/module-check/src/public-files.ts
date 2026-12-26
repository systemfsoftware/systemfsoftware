import { resolve } from 'node:path'
import type { Readers } from './readers.js'
import type { Resolver } from './resolve.js'

/** A target with a script extension, or with none; a style sheet or a JSON file is no module. */
const isCode = (target: string): boolean => /\.[cm]?[jt]sx?$/.test(target) || !/\.[^./*]+$/.test(target)

/** A path without its script extension: an entry may name the `.js` file of a `.ts` one. */
const scriptless = (path: string): string => path.replace(/\.[cm]?[jt]sx?$/, '')

const filesAt = (resolver: Resolver, path: string, files: Readers['files']): readonly string[] => {
  const star = path.indexOf('*')
  if (star < 0) {
    const file = resolver.fileAt(path)
    return file !== undefined && files.has(file) ? [file] : []
  }
  const prefix = path.slice(0, star)
  const suffix = scriptless(path.slice(star + 1))
  return [...files].flatMap(([file, { model }]) =>
    model.file.startsWith(prefix) && scriptless(model.file).endsWith(suffix) ? [file] : []
  )
}

/**
 * The files other packages can reach: each entry the manifest names and whatever it re-exports. `null` when an
 * entry leads to no file the tsconfig lists, so what is public cannot be told.
 */
export const publicFilesOf = (
  readers: Readers,
  rootDir: string,
  resolvers: readonly Resolver[],
): ReadonlySet<string> | null => {
  const entries = new Map<string, Set<string>>()
  for (const resolver of resolvers) {
    for (const [name, targets] of resolver.entryTargetsOf(rootDir)) {
      const code = targets.filter(isCode)
      if (code.length === 0) continue
      const found = entries.get(name) ?? new Set()
      for (const target of code) {
        for (const file of filesAt(resolver, resolve(rootDir, target), readers.files)) found.add(file)
      }
      entries.set(name, found)
    }
  }
  const open: string[] = []
  for (const found of entries.values()) {
    if (found.size === 0) return null
    open.push(...found)
  }
  const reached = new Set<string>()
  for (let file = open.pop(); file !== undefined; file = open.pop()) {
    if (reached.has(file)) continue
    reached.add(file)
    open.push(...readers.passesOn(file))
  }
  return reached
}
