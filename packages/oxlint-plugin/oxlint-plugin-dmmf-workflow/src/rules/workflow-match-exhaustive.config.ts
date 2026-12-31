import type { Context, ESTree } from '@oxlint/plugins'
import { isRecord } from '@systemfsoftware/oxlint-rule-options'

type IdentifierNode = ESTree.Node & { type: 'Identifier'; name: string }

export const OR_ELSE_ON_CLOSED_UNION_MESSAGE =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const OR_ELSE_ON_OPEN_DISPATCH_MESSAGE =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const MISSING_EXHAUSTIVE_MESSAGE =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const EMPTY_VISITOR = {} as const

/** Test files and folders exercise decisions as fixtures; the regime binds production code. */
export const TEST_FILE_PATTERN = /(?:^|\/)(?:tests|__fixtures__)\/|\.(test|spec|property\.test|tst)\.[cm]?tsx?$/u

export const isTestFile = (filename: string): boolean => TEST_FILE_PATTERN.test(filename)

const TEST_DISCIPLINE_SETTINGS_KEY = '@systemfsoftware/oxlint-plugin-test-discipline'

type TestDisciplineRole = 'vitest-runner' | 'test-library'

const roleOf = (context: Context): TestDisciplineRole | undefined => {
  const settings: unknown = context.settings
  if (!isRecord(settings)) return undefined
  const pluginSettings = settings[TEST_DISCIPLINE_SETTINGS_KEY]
  if (!isRecord(pluginSettings)) return undefined
  const role = pluginSettings['role']
  return role === 'vitest-runner' || role === 'test-library' ? role : undefined
}

/** A package declaring itself the runner or a testing tool runs effects and draws values by design. */
export const isTestLibraryPackage = (context: Context): boolean => roleOf(context) !== undefined

export const isOutsideProductionScope = (context: Context): boolean =>
  isTestFile(context.filename) || isTestLibraryPackage(context)

export const isIdentifier = (n: ESTree.Node): n is IdentifierNode => n.type === 'Identifier'

export const identifierName = (n: ESTree.Node): string => isIdentifier(n) ? n.name : ''

export const MATCH_ARM_KINDS: Readonly<Record<string, 'tag' | 'orElse' | 'exhaustive'>> = {
  tag: 'tag',
  orElse: 'orElse',
  exhaustive: 'exhaustive',
} as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Match dispatch inside a Workflow.make decision body must terminate with Match.exhaustive. Match.orElse is legal only over a small open record of booleans.',
  },
  schema: [{ type: 'object', properties: {}, additionalProperties: true }],
  messages: {
    orElseOnClosedUnion: OR_ELSE_ON_CLOSED_UNION_MESSAGE,
    orElseOnOpenDispatch: OR_ELSE_ON_OPEN_DISPATCH_MESSAGE,
    missingExhaustive: MISSING_EXHAUSTIVE_MESSAGE,
  },
} as const
