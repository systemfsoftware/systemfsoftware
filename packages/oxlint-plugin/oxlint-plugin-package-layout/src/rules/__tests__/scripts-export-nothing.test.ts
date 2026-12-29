import { scriptsExportNothing } from '../scripts-export-nothing.js'
import { createRuleTester } from './_tester.js'

const ruleTester = createRuleTester('/repo')

const refused = (
  name: string,
  code: string,
  relativeFile = 'app/x/scripts/a.ts',
  names = 'a',
  stem = 'a',
) => ({
  name,
  filename: `/repo/${relativeFile}`,
  code,
  errors: [{ messageId: 'scriptExports' as const, data: { file: relativeFile, names, stem } }],
})

ruleTester.run('scripts-export-nothing', scriptsExportNothing, {
  valid: [
    {
      name: 'a script that runs',
      filename: '/repo/app/x/scripts/a.ts',
      code: `import { b } from 'b'\nb()`,
    },
    { name: 'an empty export', filename: '/repo/app/x/scripts/a.ts', code: `export {}` },
    { name: 'a fixture', filename: '/repo/app/x/tests/__fixtures__/a.ts', code: `export const a = 1` },
    { name: 'a folder named like scripts', filename: '/repo/app/x/site-scripts/a.ts', code: `export const a = 1` },
  ],
  invalid: [
    refused('a constant', `export const a = 1`),
    refused('a type', `export type A = string`, undefined, 'A'),
    refused('a list', `const a = 1\nexport { a }`),
    refused('a re-export', `export { a } from './b.js'`),
    refused('a star re-export', `export * from './b.js'`, undefined, '*'),
    refused('a default export', `export default 1`, undefined, 'default'),
    refused('a nested script', `export const a = 1`, 'app/x/scripts/og/a.ts'),
    refused('a script at the repository root', `export const a = 1`, 'scripts/a.ts'),
  ],
})
