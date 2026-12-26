import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { checkPackage } from './checkPackage.js'
import { type CheckResult, formatFinding } from './types.js'

const SHOWN = 20

export interface ModuleCheckOptions {
  /** The package to check. Default: the nearest directory with a `package.json`, from the root Vite is given. */
  readonly rootDir?: string
}

/** The part of a Vite, Vitest, Rolldown or tsdown plugin this one uses, so that none of them is a dependency. */
export interface ModuleCheckPlugin {
  readonly name: string
  readonly configResolved: (config: { readonly root: string }) => void
  readonly buildStart: (this: { readonly error: (message: string) => never }) => void
}

const packageOf = (directory: string): string => {
  for (let at = resolve(directory);; at = dirname(at)) {
    if (existsSync(join(at, 'package.json'))) return at
    if (dirname(at) === at) return resolve(directory)
  }
}

const refusalOf = ({ findings }: CheckResult, rootDir: string): string => {
  const more = findings.length - SHOWN
  return [
    `${String(findings.length)} change(s) to make in ${rootDir}. Make each one below, then run again.`,
    ...findings.slice(0, SHOWN).map(formatFinding),
    ...(more > 0 ? [`${String(more)} more. \`module-check --project ${rootDir}\` lists them all.`] : []),
  ].join('\n')
}

/**
 * Stops a build or a test run while a file of the package has to divide or to join another.
 * It reads the files on disk, so a run of one test gets the verdict of a run of all of them.
 */
export const moduleCheck = (options: ModuleCheckOptions = {}): ModuleCheckPlugin => {
  let root = process.cwd()
  return {
    name: 'module-check',
    configResolved(config) {
      root = config.root
    },
    buildStart() {
      const rootDir = options.rootDir === undefined ? packageOf(root) : resolve(options.rootDir)
      const result = checkPackage({ rootDir })
      if (!result.ok) this.error(refusalOf(result, rootDir))
    },
  }
}
