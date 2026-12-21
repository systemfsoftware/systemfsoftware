import { banDataTaggedError } from './rules/ban-data-taggederror.js'
import { noManualTagMember } from './rules/no-manual-tag-member.js'
import { noManualTagProperty } from './rules/no-manual-tag-property.js'
import { schemaCheckedElementNamed } from './rules/schema-checked-element-named.js'
import { schemaFilterConstructiveGeneration } from './rules/schema-filter-constructive-generation.js'
import { schemaRecursiveUnionBudget } from './rules/schema-recursive-union-budget.js'
import { taggedErrorRequiresMessage } from './rules/tagged-error-requires-message.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-effect-schema'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

const recommendedRules = {
  [rule('ban-data-taggederror')]: 'error',
  [rule('no-manual-tag-member')]: 'error',
  [rule('no-manual-tag-property')]: 'error',
  [rule('schema-checked-element-named')]: 'error',
  [rule('schema-filter-constructive-generation')]: 'error',
  [rule('schema-recursive-union-budget')]: 'error',
  [rule('tagged-error-requires-message')]: 'error',
} as const

export default {
  meta: {
    name: PLUGIN_NAME,
  },
  rules: {
    'ban-data-taggederror': banDataTaggedError,
    'no-manual-tag-member': noManualTagMember,
    'no-manual-tag-property': noManualTagProperty,
    'schema-checked-element-named': schemaCheckedElementNamed,
    'schema-filter-constructive-generation': schemaFilterConstructiveGeneration,
    'schema-recursive-union-budget': schemaRecursiveUnionBudget,
    'tagged-error-requires-message': taggedErrorRequiresMessage,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
