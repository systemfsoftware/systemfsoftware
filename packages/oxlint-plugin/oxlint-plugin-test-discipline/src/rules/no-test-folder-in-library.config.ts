import { configurationErrorMessage, OptionsSchema } from './applications.js'

export const EXPECTED = 'a library holds no tests/, test/ or __fixtures__/ folder' as const

export const FIX =
  'move a check of one function into src/**/__tests__/<stem>.test.ts beside it; move a check that needs the built package or a real service into an application folder; delete a file that only feeds a test, and draw a schema the source already has' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A library holds no tests/, test/ or __fixtures__/ folder. A file under a folder whose name is tests, test or __fixtures__, based on the path relative to the working directory the linter runs in, is refused unless it lies under an application folder named by the required applications option or, for test, under a src/ folder (where test/ may be a module name). A check of one function lives in src/**/__tests__/ beside it, a check that needs the built package or a real service lives in an application folder, a file that only feeds a test is deleted, and a schema is drawn from the source that already declares it. Application folders are relative to the working directory the linter runs in (the rule context cwd); when lint runs from a package folder, prefix them with the path to the repository root, for example ["../../apps/", "../../test/"].',
  },
  schema: [OptionsSchema],
  messages: {
    testFolderInLibrary:
      '`{{name}}` is in a test folder (`{{folder}}/`) in a library. Expected: {{expected}}. Actual: a file under {{folder}}/ outside the application folders ({{applications}}). Fix: {{fix}}.',
    configurationError: configurationErrorMessage('no-test-folder-in-library'),
  },
} as const
