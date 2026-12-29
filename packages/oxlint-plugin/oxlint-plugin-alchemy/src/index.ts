import { runFileDefaultStack } from './rules/run-file-default-stack.js'
import { workerEntryHasHandler } from './rules/worker-entry-has-handler.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-alchemy'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

const recommendedRules = {
  [rule('run-file-default-stack')]: 'error',
} as const

export default {
  meta: {
    name: PLUGIN_NAME,
  },
  rules: {
    'run-file-default-stack': runFileDefaultStack,
    'worker-entry-has-handler': workerEntryHasHandler,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
