import { banClasses } from './rules/ban-classes.js'
import { banErrorString } from './rules/ban-error-string.js'
import { banUnknown } from './rules/ban-unknown.js'
import { internalExportJsdoc } from './rules/internal-export-jsdoc.js'
import { mediumOwnsNoRecovery } from './rules/medium-owns-no-recovery.js'
import { noBodylessStatusAssertion } from './rules/no-bodyless-status-assertion.js'
import { noDirectTagAccess } from './rules/no-direct-tag-access.js'
import { noEitherTagAssertions } from './rules/no-either-tag-assertions.js'
import { sandwichShellIsStraightLine } from './rules/sandwich-shell-is-straight-line.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-cell-architecture'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

const recommendedRules = {
  [rule('ban-classes')]: 'error',
  [rule('ban-error-string')]: 'error',
  [rule('ban-unknown')]: 'error',
  [rule('internal-export-jsdoc')]: 'error',
  [rule('no-bodyless-status-assertion')]: 'error',
  [rule('no-direct-tag-access')]: 'error',
  [rule('no-either-tag-assertions')]: 'error',
  [rule('sandwich-shell-is-straight-line')]: 'error',
  [rule('medium-owns-no-recovery')]: 'error',
} as const

export default {
  meta: {
    name: PLUGIN_NAME,
  },
  rules: {
    'ban-classes': banClasses,
    'ban-error-string': banErrorString,
    'ban-unknown': banUnknown,
    'internal-export-jsdoc': internalExportJsdoc,
    'no-bodyless-status-assertion': noBodylessStatusAssertion,
    'no-direct-tag-access': noDirectTagAccess,
    'no-either-tag-assertions': noEitherTagAssertions,
    'sandwich-shell-is-straight-line': sandwichShellIsStraightLine,
    'medium-owns-no-recovery': mediumOwnsNoRecovery,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
