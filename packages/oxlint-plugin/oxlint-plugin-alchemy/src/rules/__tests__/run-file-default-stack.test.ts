import { runFileDefaultStack } from '../run-file-default-stack.js'
import { createRuleTester } from './_tester.js'

const STACK_PACKAGE = '@example/alchemy'
const configured = [{ stackPackage: STACK_PACKAGE }]
const expectedDefault = '`export default Alchemy.Stack(...)`'
const fixDefault = 'export the stack directly as `export default Alchemy.Stack(...)`'
const expectedConfigured =
  `\`export default Stack(...)\` imported from \`${STACK_PACKAGE}\`, or \`export default Alchemy.Stack(...)\``
const fixConfigured =
  `import \`Stack\` from \`${STACK_PACKAGE}\` (or use \`Alchemy.Stack\`) and export the stack directly as \`export default Stack(...)\``

createRuleTester().run('run-file-default-stack', runFileDefaultStack, {
  valid: [
    {
      name: 'Should_Pass_When_RunFileDefaultExportsTheConfiguredStackPackage',
      filename: '/repo/apps/example/alchemy.run.ts',
      options: configured,
      code: `
        import { Stack } from '${STACK_PACKAGE}'
        export default Stack({ name: 'Example' })
      `,
    },
    {
      name: 'Should_Pass_When_RunFileDefaultExportsAnAliasedStackFromTheConfiguredPackage',
      filename: '/repo/apps/example/alchemy.run.ts',
      options: configured,
      code: `
        import { Stack as S } from '${STACK_PACKAGE}'
        export default S({ name: 'Example' })
      `,
    },
    {
      name: 'Should_Pass_When_RunFileOnlyDefaultExportsAlchemyStack',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        import * as Alchemy from 'alchemy'
        const state = null
        export default Alchemy.Stack('Example', { state }, program)
      `,
    },
    {
      name: 'Should_Pass_When_RunFileHasNoExports',
      filename: '/repo/apps/example/seed.run.ts',
      code: `
        const value = 1
        console.log(value)
      `,
    },
    {
      name: 'Should_Pass_When_RunFileIsEmpty',
      filename: '/repo/apps/example/empty.run.ts',
      code: '',
    },
    {
      name: 'Should_Pass_When_FileOutsideRunSuffixExportsNamedValues',
      filename: '/repo/apps/example/alchemy.ts',
      code: `export const helper = 1`,
    },
    {
      name: 'Should_Pass_When_TsxRunSuffixIsOutsideRuleScope',
      filename: '/repo/apps/example/alchemy.run.tsx',
      code: `export const helper = 1`,
    },
  ],

  invalid: [
    {
      name: 'Should_Report_When_StackPackageOptionIsInvalid',
      filename: '/repo/apps/example/alchemy.run.ts',
      options: [{ stackPackage: 123 }],
      code: `export default Alchemy.Stack('Example', {})`,
      errors: [{ messageId: 'configurationError' }],
    },
    {
      name: 'Should_Report_When_RunFileCallsAStackFromElsewhere',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        import { Stack } from './stack-program.js'
        export default Stack({ name: 'Example' })
      `,
      errors: [{
        messageId: 'defaultNotStack',
        data: { expected: expectedDefault, actual: `Stack({ name: 'Example' })`, fix: fixDefault },
      }],
    },
    {
      name: 'Should_Report_When_RunFileUsesTheConfiguredPackageWithoutTheOption',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        import { Stack } from '${STACK_PACKAGE}'
        export default Stack({ name: 'Example' })
      `,
      errors: [{
        messageId: 'defaultNotStack',
        data: { expected: expectedDefault, actual: `Stack({ name: 'Example' })`, fix: fixDefault },
      }],
    },
    {
      name: 'Should_Report_When_RunFileDefaultExportIsNotTheConfiguredOrAlchemyStack',
      filename: '/repo/apps/example/alchemy.run.ts',
      options: configured,
      code: `
        import { Stack } from './stack-program.js'
        export default Stack({ name: 'Example' })
      `,
      errors: [{
        messageId: 'defaultNotStack',
        data: { expected: expectedConfigured, actual: `Stack({ name: 'Example' })`, fix: fixConfigured },
      }],
    },
    {
      name: 'Should_Report_When_RunFileExportsNamedValue',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        const value = 1
        export const helper = value
        export default Alchemy.Stack('Example', {})
      `,
      errors: [{ messageId: 'namedExport', data: { name: 'helper' } }],
    },
    {
      name: 'Should_Report_When_RunFileExportsNamedType',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        export type Shape = { readonly value: number }
        export default Alchemy.Stack('Example', {})
      `,
      errors: [{ messageId: 'namedExport', data: { name: 'Shape' } }],
    },
    {
      name: 'Should_Report_When_RunFileExportsMultipleNamedDeclarations',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        const value = 1
        export const first = value
        export type Second = { readonly value: number }
        export { value as renamed }
        export * from './other.js'
        export * as nested from './nested.js'
        export default Alchemy.Stack('Example', {})
      `,
      errors: [
        { messageId: 'namedExport', data: { name: 'first' } },
        { messageId: 'namedExport', data: { name: 'Second' } },
        { messageId: 'namedExport', data: { name: 'renamed' } },
        { messageId: 'namedExport', data: { name: "* from './other.js'" } },
        { messageId: 'namedExport', data: { name: "* as nested from './nested.js'" } },
      ],
    },
    {
      name: 'Should_Report_When_RunFileExportsEmptyNamedDeclaration',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        export {}
        export default Alchemy.Stack('Example', {})
      `,
      errors: [{ messageId: 'namedExport', data: { name: 'named export' } }],
    },
    {
      name: 'Should_Report_When_RunFileExportsEmptyReExport',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `
        export {} from './other.js'
        export default Alchemy.Stack('Example', {})
      `,
      errors: [{ messageId: 'namedExport', data: { name: "export from './other.js'" } }],
    },
    {
      name: 'Should_Report_When_RunFileDefaultExportIsNotAlchemyStack',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `export default defineStack('Example')`,
      errors: [{
        messageId: 'defaultNotStack',
        data: { expected: expectedDefault, actual: `defineStack('Example')`, fix: fixDefault },
      }],
    },
    {
      name: 'Should_Report_When_RunFileDefaultExportCallsAnotherAlchemyMember',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `export default Alchemy.Config('Example')`,
      errors: [{
        messageId: 'defaultNotStack',
        data: { expected: expectedDefault, actual: `Alchemy.Config('Example')`, fix: fixDefault },
      }],
    },
    {
      name: 'Should_Report_When_RunFileDefaultExportIsIdentifier',
      filename: '/repo/apps/example/alchemy.run.ts',
      code: `export default Alchemy.Stack`,
      errors: [{
        messageId: 'defaultNotStack',
        data: { expected: expectedDefault, actual: 'Alchemy.Stack', fix: fixDefault },
      }],
    },
  ],
})
