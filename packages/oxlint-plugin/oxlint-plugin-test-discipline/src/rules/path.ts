import { Array as A, Schema as S } from 'effect'
import { relative, resolve, sep } from 'node:path'
import { TEST_BASENAME, TEST_DIR, TEST_TREE_DIRS } from './path.config.js'

const PathSegments = S.NonEmptyArray(S.String)

const segmentsOf = (filename: string): A.NonEmptyReadonlyArray<string> =>
  S.decodeUnknownSync(PathSegments)(filename.split('/'))

export const basenameOf = (filename: string): string => A.lastNonEmpty(segmentsOf(filename))

/** Directory segments only — the basename never counts as a directory. */
export const directoriesOf = (filename: string): readonly string[] => A.initNonEmpty(segmentsOf(filename))

export const isUnderSrc = (filename: string): boolean => directoriesOf(filename).includes('src')

export const isInTestsImportScope = (filename: string): boolean => {
  const segments = segmentsOf(filename)
  const directories = A.initNonEmpty(segments)
  if (directories.some((segment) => segment === 'src')) return false
  return isTestFile(A.lastNonEmpty(segments)) || directories.some((segment) => TEST_TREE_DIRS.has(segment))
}

export const isInConfiguredTestDir = (filename: string, dirs: readonly string[]): boolean =>
  directoriesOf(filename).some((segment) => dirs.includes(segment))

/** Walks a path relative to `cwd` for a directory named in `names`; `test/` under `src/` is a module name. */
export const testFolderInPath = (
  path: string,
  cwd: string,
  names: ReadonlySet<string>,
): string | undefined => {
  const relativePath = relative(cwd, resolve(cwd, path)).split(sep).join('/')
  let sawSrc = false
  for (const segment of relativePath.split('/').slice(0, -1)) {
    if (segment === 'src') {
      sawSrc = true
      continue
    }
    if (segment === TEST_DIR && sawSrc) continue
    if (names.has(segment)) return segment
  }
  return undefined
}

export const isTestFile = (basename: string): boolean => TEST_BASENAME.test(basename)

const CELL_SUFFIX = /\.([^.]+)\.[cm]?tsx?$/

export const cellOf = (basename: string): string | undefined => CELL_SUFFIX.exec(basename)?.[1]
