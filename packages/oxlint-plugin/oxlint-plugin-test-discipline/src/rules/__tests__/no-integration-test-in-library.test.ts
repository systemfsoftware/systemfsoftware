import { noIntegrationTestInLibrary } from '../no-integration-test-in-library.js'
import { createRuleTester } from './_tester.js'

const gherkin = '@systemfsoftware/effect-gherkin-spec'
const applications = ['apps/', 'test/']
const options = [{ applications }]

const refused = (name: string, folders = applications) => [{
  messageId: 'integrationTestInLibrary' as const,
  data: { name, applications: folders.join(', ') },
}]

const ruleTester = createRuleTester('/repo')

ruleTester.run('no-integration-test-in-library', noIntegrationTestInLibrary, {
  valid: [
    {
      name: 'a property or unit test in a library without a harness import',
      filename: '/repo/packages/lib/src/__tests__/settle.test.ts',
      code: `it('settles', () => {})`,
      options,
    },
    {
      name: 'a type-only Gherkin import in a library test',
      filename: '/repo/packages/lib/src/__tests__/settle.test.ts',
      code: `import type { makeFeature } from '${gherkin}'\nexport type Feature = typeof makeFeature`,
      options,
    },
    {
      name: 'a Gherkin import in a test file under an application folder',
      filename: '/repo/apps/shop/tests/checkout.test.ts',
      code: `import { makeFeature } from '${gherkin}'`,
      options,
    },
    {
      name: 'an integration test in a nested folder under an application folder',
      filename: '/repo/apps/shop/nested/tests/checkout.integration.test.ts',
      code: `it('checks out', () => {})`,
      options,
    },
    {
      name: 'an integration test tsx file in the test application folder',
      filename: '/repo/test/suites/checkout.integration.test.tsx',
      code: `it('checks out', () => {})`,
      options,
    },
    {
      name: 'an integration test under the second application folder',
      filename: '/repo/test/suites/checkout.integration.test.ts',
      code: `it('checks out', () => {})`,
      options,
    },
    {
      name: 'a Gherkin test in the repository application folder when lint runs from a package folder',
      cwd: '/repo/packages/lib',
      filename: '/repo/apps/shop/tests/checkout.test.ts',
      code: `import { makeFeature } from '${gherkin}'`,
      options: [{ applications: ['../../apps/', '../../test/'] }],
    },
  ],
  invalid: [
    {
      name: 'an integration test ts file outside application folders',
      filename: '/repo/packages/lib/tests/checkout.integration.test.ts',
      code: `it('checks out', () => {})`,
      options,
      errors: refused('checkout.integration.test.ts'),
    },
    {
      name: 'an integration test tsx file outside application folders',
      filename: '/repo/packages/lib/tests/checkout.integration.test.tsx',
      code: `it('checks out', () => {})`,
      options,
      errors: refused('checkout.integration.test.tsx'),
    },
    {
      name: 'a test file importing the Gherkin harness at run time',
      filename: '/repo/packages/lib/src/__tests__/checkout.test.ts',
      code: `import { makeFeature } from '${gherkin}'`,
      options,
      errors: refused('checkout.test.ts'),
    },
    {
      name: 'a test file with a side-effect Gherkin import',
      filename: '/repo/packages/lib/src/__tests__/checkout.test.ts',
      code: `import '${gherkin}'`,
      options,
      errors: refused('checkout.test.ts'),
    },
    {
      name: 'a test file importing a value beside a type from Gherkin',
      filename: '/repo/packages/lib/src/__tests__/checkout.test.ts',
      code: `import { type makeFeature, it } from '${gherkin}'`,
      options,
      errors: refused('checkout.test.ts'),
    },
    {
      name: 'a path that merely starts with the same letters as an application folder',
      filename: '/repo/apps-shared/checkout.integration.test.ts',
      code: `it('checks out', () => {})`,
      options: [{ applications: ['apps/'] }],
      errors: refused('checkout.integration.test.ts', ['apps/']),
    },
    {
      name: 'an integration test in a package test folder when test/ is configured at the repository root',
      filename: '/repo/packages/lib/test/x.integration.test.ts',
      code: `it('checks out', () => {})`,
      options,
      errors: refused('x.integration.test.ts'),
    },
    {
      name: 'an integration test in a package apps folder when apps/ is configured at the repository root',
      filename: '/repo/packages/apps/x.integration.test.ts',
      code: `it('checks out', () => {})`,
      options,
      errors: refused('x.integration.test.ts'),
    },
    {
      name: 'an integration test in the package own test folder when lint runs from that package',
      cwd: '/repo/packages/lib',
      filename: '/repo/packages/lib/test/checkout.integration.test.ts',
      code: `it('checks out', () => {})`,
      options: [{ applications: ['../../apps/', '../../test/'] }],
      errors: refused('checkout.integration.test.ts', ['../../apps/', '../../test/']),
    },
    {
      name: 'a missing applications option reports a configuration error',
      filename: '/repo/packages/lib/src/index.ts',
      code: `export const value = 1`,
      errors: [{ messageId: 'configurationError' }],
    },
  ],
})
