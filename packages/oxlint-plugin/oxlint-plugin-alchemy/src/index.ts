import { runFileDefaultStack } from './rules/run-file-default-stack.js'
import { workerDeclaredByAlchemy } from './rules/worker-declared-by-alchemy.js'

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
    'worker-declared-by-alchemy': workerDeclaredByAlchemy,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
