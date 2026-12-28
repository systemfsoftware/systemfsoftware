import { noProductFakes } from '../no-product-fakes.js'
import { createRuleTester } from './_tester.js'

const ruleTester = createRuleTester()

ruleTester.run('no-product-fakes', noProductFakes, {
  valid: [
    {
      name: 'Should_Pass_When_TestUsesRealAssertions',
      filename: 'src/app.test.ts',
      code: `import { expect } from 'vitest'; expect(1).toBe(1)`,
    },
    {
      name: 'Should_Pass_When_OtherObjectHasMemberName',
      filename: 'src/app.test.ts',
      code: `interface Api { mock(value: string): void }; const api: Api = { mock() {} }; api.mock('x')`,
    },
    {
      name: 'Should_Pass_When_VitestConfigUsesNodeEnvironment',
      filename: 'vitest.config.ts',
      code: `export default { test: { environment: 'node' } }`,
    },
    {
      name: 'Should_Pass_When_NonConfigFileMentionsJsdomEnvironment',
      filename: 'src/app.ts',
      code: `export const config = { environment: 'jsdom' }`,
    },
    {
      name: 'Should_Pass_When_EnvironmentKeyIsComputed',
      filename: 'vitest.config.ts',
      code: `export default { test: { ['environment']: 'jsdom' } }`,
    },
    {
      name: 'Should_Pass_When_EnvironmentValueIsNotAStringLiteral',
      filename: 'vitest.config.ts',
      code: `const env = 'jsdom'; export default { test: { environment: env } }`,
    },
    {
      name: 'Should_Pass_When_ViMemberIsNotATestDouble',
      filename: 'src/app.test.ts',
      code: `vi.clearAllMocks()`,
    },
    {
      name: 'Should_Pass_When_ComputedMemberIsNotAString',
      filename: 'src/app.test.ts',
      code: `vi[0]()`,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_ViMakesATestDouble',
      filename: 'src/app.test.ts',
      code: `vi.fn()`,
      errors: [{ messageId: 'fakeApi', data: { name: 'vi.fn' } }],
    },
    {
      name: 'Should_Report_When_ComputedViMemberSpies',
      filename: 'src/app.test.ts',
      code: `vi['spyOn'](target, 'method')`,
      errors: [{ messageId: 'fakeApi', data: { name: 'vi.spyOn' } }],
    },
    {
      name: 'Should_Report_When_SbMocksAModule',
      filename: 'src/Home.stories.tsx',
      code: `sb.mock('../src/io/layer.ts')`,
      errors: [{ messageId: 'fakeApi', data: { name: 'sb.mock' } }],
    },
    {
      name: 'Should_Report_When_ImportingMsw',
      filename: 'src/app.test.ts',
      code: `import { http } from 'msw'`,
      errors: [{ messageId: 'bannedImport', data: { module: 'msw' } }],
    },
    {
      name: 'Should_Report_When_ImportingMswBrowser',
      filename: 'src/app.test.ts',
      code: `import { Browser } from 'msw/browser'`,
      errors: [{ messageId: 'bannedImport', data: { module: 'msw/browser' } }],
    },
    {
      name: 'Should_Report_When_ImportingJsdom',
      filename: 'src/app.test.ts',
      code: `import 'jsdom'`,
      errors: [{ messageId: 'bannedImport', data: { module: 'jsdom' } }],
    },
    {
      name: 'Should_Report_When_ImportingHappyDom',
      filename: 'src/app.test.ts',
      code: `import 'happy-dom'`,
      errors: [{ messageId: 'bannedImport', data: { module: 'happy-dom' } }],
    },
    {
      name: 'Should_Report_When_ImportingHappyDomPackage',
      filename: 'src/app.test.ts',
      code: `import { GlobalRegistrator } from '@happy-dom/global-registrator'`,
      errors: [{ messageId: 'bannedImport', data: { module: '@happy-dom/global-registrator' } }],
    },
    {
      name: 'Should_Report_When_VitestConfigUsesJsdomEnvironment',
      filename: 'vitest.config.ts',
      code: `export default { test: { environment: 'jsdom' } }`,
      errors: [{ messageId: 'bannedEnvironment', data: { environment: 'jsdom' } }],
    },
    {
      name: 'Should_Report_When_MtsVitestConfigUsesHappyDomEnvironment',
      filename: 'vitest.config.mts',
      code: `export default { test: { environment: 'happy-dom' } }`,
      errors: [{ messageId: 'bannedEnvironment', data: { environment: 'happy-dom' } }],
    },
  ],
})
