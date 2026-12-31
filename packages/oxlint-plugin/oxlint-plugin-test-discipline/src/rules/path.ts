import { SANCTIONED_TEST_DIRS, TEST_BASENAME, TEST_TREE_DIRS } from './path.config.js'

const segmentsOf = (filename: string): readonly string[] => filename.split('/')

export const basenameOf = (filename: string): string => segmentsOf(filename).at(-1) ?? ''

/** Directory segments only — the basename never counts as a directory. */
export const directoriesOf = (filename: string): readonly string[] => segmentsOf(filename).slice(0, -1)

export const isUnderSrc = (filename: string): boolean => directoriesOf(filename).includes('src')

export const isInSanctionedTestDir = (filename: string): boolean =>
  directoriesOf(filename).some((segment) => SANCTIONED_TEST_DIRS.has(segment))

export const isInTestsImportScope = (filename: string): boolean => {
  const segments = segmentsOf(filename)
  const directories = segments.slice(0, -1)
  if (directories.some((segment) => segment === 'src')) return false
  return isTestFile(basenameOf(filename)) || directories.some((segment) => TEST_TREE_DIRS.has(segment))
}

export const isInConfiguredTestDir = (filename: string, dirs: readonly string[]): boolean =>
  directoriesOf(filename).some((segment) => dirs.includes(segment))

export const isTestFile = (basename: string): boolean => TEST_BASENAME.test(basename)

const CELL_SUFFIX = /\.([^.]+)\.[cm]?tsx?$/

export const cellOf = (basename: string): string | undefined => CELL_SUFFIX.exec(basename)?.[1]
