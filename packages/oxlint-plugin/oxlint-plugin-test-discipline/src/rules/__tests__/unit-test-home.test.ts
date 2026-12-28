import { unitTestHome } from '../unit-test-home.js'
import { createRuleTester } from './_tester.js'

const code = `it('waits one poll', () => {})`

const ruleTester = createRuleTester()

ruleTester.run('unit-test-home', unitTestHome, {
  valid: [
    { name: 'a test in the tests folder', filename: '/repo/x/src/__tests__/settle.test.ts', code },
    { name: 'a test in a nested tests folder', filename: '/repo/x/src/news/__tests__/merge.test.tsx', code },
    { name: 'a test in tests outside src', filename: '/repo/x/tests/x.test.ts', code },
    { name: 'a test in e2e outside src', filename: '/repo/x/e2e/x.test.ts', code },
    { name: 'a property in the tests folder', filename: '/repo/x/src/__tests__/settle.property.test.ts', code },
    { name: 'a source file', filename: '/repo/x/src/settle.ts', code: 'export const settle = 1' },
  ],
  invalid: [
    {
      name: 'a test beside its module',
      filename: '/repo/x/src/settle.test.ts',
      code,
      errors: [{ messageId: 'outsideTestsFolder', data: { name: 'settle.test.ts' } }],
    },
    {
      name: 'a component test beside its module',
      filename: '/repo/x/src/news/merge.test.tsx',
      code,
      errors: [{ messageId: 'outsideTestsFolder', data: { name: 'merge.test.tsx' } }],
    },
  ],
})
