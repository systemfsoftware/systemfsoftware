import { configurationErrorMessage, OptionsSchema } from './applications.js'
import { MESSAGE } from './path.config.js'

export const REACH_IN_EXPECTED = 'a package name or subpath, or a sibling helper under the test tree'
export const REACH_IN_ACTUAL = 'a relative import that reaches src or climbs into an internal folder'
export const REACH_IN_FIX =
  'rewrite onto the published package name when the binding is public. Delete the test when the subject is an internal'

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Forbid a test in an application folder named by the required applications option from relative-importing src or climbing into an internal folder. Files outside the application folders are not judged.',
  },
  schema: [OptionsSchema],
  messages: {
    sourceReachIn: MESSAGE,
    configurationError: configurationErrorMessage('tests-import-public-api'),
  },
} as const
