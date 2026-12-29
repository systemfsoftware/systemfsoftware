import { EXPECTED, FIX } from '../no-test-folder-in-library.config.js'
import { noTestFolderInLibrary } from '../no-test-folder-in-library.js'
import { createRuleTester } from './_tester.js'

const applications = ['apps/', 'test/']
const options = [{ applications }]

const refused = (name: string, folder: string, folders: readonly string[] = applications) => [{
  messageId: 'testFolderInLibrary' as const,
  data: {
    name,
    folder,
    expected: EXPECTED,
    applications: folders.length === 0 ? 'none' : folders.join(', '),
    fix: FIX,
  },
}]

const ruleTester = createRuleTester('/repo')

ruleTester.run('no-test-folder-in-library', noTestFolderInLibrary, {
  valid: [
    {
      name: 'a source file in a library',
      filename: '/repo/packages/lib/src/order.ts',
      code: 'export const order = 1',
      options,
    },
    {
      name: 'a unit test in a nested tests folder beside the module',
      filename: '/repo/packages/lib/src/order/__tests__/order.test.ts',
      code: `it('orders', () => {})`,
      options,
    },
    {
      name: 'a source file in a test-named module folder under src',
      filename: '/repo/packages/lib/src/test/order.ts',
      code: 'export const order = 1',
      options,
    },
    {
      name: 'a source file in a nested test-named module folder under src',
      filename: '/repo/packages/lib/src/order/test/order.ts',
      code: 'export const order = 1',
      options,
    },
    {
      name: 'a source file in a checkout whose path contains tests outside the working directory',
      cwd: '/home/me/tests/repo',
      filename: '/home/me/tests/repo/packages/lib/src/order.ts',
      code: 'export const order = 1',
      options: [{ applications: ['apps/', 'test/'] }],
    },
    {
      name: 'a test file under an application folder in a checkout whose path contains tests',
      cwd: '/home/me/tests/repo',
      filename: '/home/me/tests/repo/apps/shop/tests/order.ts',
      code: 'export const order = 1',
      options: [{ applications: ['apps/', 'test/'] }],
    },
    {
      name: 'a test file under an application folder tests directory',
      filename: '/repo/apps/shop/tests/order.integration.test.ts',
      code: `it('orders', () => {})`,
      options,
    },
    {
      name: 'a fixture under an application folder fixtures directory',
      filename: '/repo/apps/shop/tests/__fixtures__/order.schema.ts',
      code: 'export const order = 1',
      options,
    },
    {
      name: 'a fixture under the second application folder',
      filename: '/repo/test/suites/__fixtures__/order.ts',
      code: 'export const order = 1',
      options,
    },
    {
      name: 'an application folder named from a package working directory',
      cwd: '/repo/packages/lib',
      filename: '/repo/apps/shop/tests/__fixtures__/order.ts',
      code: 'export const order = 1',
      options: [{ applications: ['../../apps/', '../../test/'] }],
    },
  ],
  invalid: [
    {
      name: 'a test file under a library tests directory',
      filename: '/repo/packages/lib/tests/order.integration.test.ts',
      code: `it('orders', () => {})`,
      options,
      errors: refused('order.integration.test.ts', 'tests'),
    },
    {
      name: 'a test module under a library test folder outside src',
      filename: '/repo/packages/lib/test/order.ts',
      code: 'export const order = 1',
      options,
      errors: refused('order.ts', 'test'),
    },
    {
      name: 'a test folder before src is still refused',
      filename: '/repo/packages/lib/test/src/order.ts',
      code: 'export const order = 1',
      options,
      errors: refused('order.ts', 'test'),
    },
    {
      name: 'a fixture under a library tests fixtures directory',
      filename: '/repo/packages/lib/tests/__fixtures__/order.schema.ts',
      code: 'export const order = 1',
      options,
      errors: refused('order.schema.ts', 'tests'),
    },
    {
      name: 'a fixture under a library src fixtures directory',
      filename: '/repo/packages/lib/src/__fixtures__/fake.ts',
      code: 'export const fake = 1',
      options,
      errors: refused('fake.ts', '__fixtures__'),
    },
    {
      name: 'a fixture under a nested library fixtures directory',
      filename: '/repo/packages/lib/src/order/__fixtures__/order.schema.ts',
      code: 'export const order = 1',
      options,
      errors: refused('order.schema.ts', '__fixtures__'),
    },
    {
      name: 'a path whose letters start like an application folder',
      filename: '/repo/apps-shared/x/tests/order.ts',
      code: 'export const order = 1',
      options: [{ applications: ['apps/'] }],
      errors: refused('order.ts', 'tests', ['apps/']),
    },
    {
      name: 'a test file under a package tests folder when the applications are the repository ones',
      cwd: '/repo',
      filename: '/repo/packages/lib/tests/order.test.ts',
      code: `it('orders', () => {})`,
      options,
      errors: refused('order.test.ts', 'tests'),
    },
    {
      name: 'a file under tests when the applications option is empty',
      filename: '/repo/packages/lib/tests/order.test.ts',
      code: `it('orders', () => {})`,
      options: [{ applications: [] }],
      errors: refused('order.test.ts', 'tests', []),
    },
    {
      name: 'a missing applications option reports a configuration error',
      filename: '/repo/packages/lib/src/index.ts',
      code: 'export const value = 1',
      errors: [{ messageId: 'configurationError' }],
    },
  ],
})
