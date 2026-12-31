import type { Context, ESTree } from '@oxlint/plugins'
import { isRecord, optionalStringArrayOption } from '@systemfsoftware/oxlint-rule-options'
import { isAbsolute, relative, resolve, sep } from 'node:path'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    applications: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
} as const

export const OptionsSchema = OPTIONS_SCHEMA

const normalizedPath = (path: string): string => path.replace(/\\/g, '/')

const decodeApplications = (options: unknown): readonly string[] | undefined =>
  isRecord(options) ? optionalStringArrayOption(options['applications']) : undefined

const applicationRoots = (cwd: string, applications: readonly string[]): readonly string[] =>
  applications
    .filter((folder) => folder.trim() !== '')
    .map((folder) => resolve(cwd, normalizedPath(folder)))

const isUnderApplication = (filename: string, cwd: string, roots: readonly string[]): boolean => {
  const path = resolve(cwd, normalizedPath(filename))
  return roots.some((root) => {
    const rel = relative(root, path)
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
  })
}

export interface ApplicationScope {
  readonly applications: readonly string[]
  readonly label: string
  readonly contains: (filename: string) => boolean
}

export const applicationScopeOf = (context: Context): ApplicationScope | undefined => {
  const applications = decodeApplications(context.options[0] ?? {})
  if (applications === undefined) return undefined
  const roots = applicationRoots(context.cwd, applications)
  return {
    applications,
    label: applications.length === 0 ? 'none' : applications.join(', '),
    contains: (filename) => isUnderApplication(filename, context.cwd, roots),
  }
}

export const configurationErrorMessage = (ruleName: string): string =>
  `\`${ruleName}\` requires the \`applications\` option: a list of folders relative to the working directory the linter runs in, for example ["apps/", "test/"]. When lint runs from a package folder, state the repository folders from there, for example ["../../apps/", "../../test/"], because the rule cannot tell an application from a library without it.`

export const reportConfigurationError = (context: Context): { Program(node: ESTree.Program): void } => ({
  Program(node: ESTree.Program) {
    context.report({ node, messageId: 'configurationError' })
  },
})
