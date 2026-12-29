import { srcStaysInside } from '../src-stays-inside.js'
import { createRuleTester } from './_tester.js'

const aliasOptions = [{ aliasPrefixes: ['~src/', '@src/'] }]

const refused = (name: string, filename: string, code: string, specifier: string, options?: typeof aliasOptions) => ({
  name,
  filename,
  code,
  ...(options === undefined ? {} : { options }),
  errors: [{ messageId: 'srcFromOutside' as const, data: { specifier } }],
})

createRuleTester().run('src-stays-inside', srcStaysInside, {
  valid: [
    { name: 'a sibling inside src', filename: '/repo/app/x/src/a.ts', code: `import { b } from './b.js'` },
    { name: 'src reaching out of itself', filename: '/repo/app/x/src/a.ts', code: `import { b } from '../site/b.js'` },
    { name: 'a test under src', filename: '/repo/app/x/src/__tests__/a.test.ts', code: `import { b } from '../b.js'` },
    {
      name: 'a configured alias inside src',
      filename: '/repo/app/x/src/a.ts',
      options: aliasOptions,
      code: `import { b } from '~src/b.js'`,
    },
    {
      name: 'a second configured alias inside src',
      filename: '/repo/app/x/src/a.ts',
      options: aliasOptions,
      code: `import { b } from '@src/b.js'`,
    },
    {
      name: 'an alias prefix is ordinary when not configured',
      filename: '/repo/app/x/scripts/a.ts',
      code: `import { b } from '~src/b.js'`,
    },
    {
      name: 'a type assertion file',
      filename: '/repo/app/x/test-types/a.tst.ts',
      code: `import { b } from '../src/b.js'`,
    },
    {
      name: 'the Storybook preview',
      filename: '/repo/app/x/.storybook/preview.tsx',
      code: `import '../src/b.css'`,
    },
    {
      name: 'a Worker entry path is not an import',
      filename: '/repo/app/x/alchemy.run.ts',
      code: `const main = new URL('./src/worker.ts', import.meta.url)`,
    },
    {
      name: 'a package by name',
      filename: '/repo/app/x/tests/a.ts',
      code: `import { b } from '@example/x'`,
    },
    {
      name: 'a directory named like src',
      filename: '/repo/app/x/tests/a.ts',
      code: `import { b } from '../srcs/b.js'`,
    },
  ],
  invalid: [
    refused('a static import from a test', '/repo/app/x/tests/a.ts', `import { b } from '../src/b.js'`, '../src/b.js'),
    refused(
      'a type import from a script',
      '/repo/app/x/scripts/a.ts',
      `import type { B } from '../src/b.js'`,
      '../src/b.js',
    ),
    refused(
      'a re-export from a run file',
      '/repo/app/x/alchemy.run.ts',
      `export { b } from './src/b.js'`,
      './src/b.js',
    ),
    refused('a star re-export', '/repo/app/x/index.ts', `export * from './src/b.js'`, './src/b.js'),
    refused('a dynamic import', '/repo/app/x/scripts/a.ts', `const b = await import('../src/b.js')`, '../src/b.js'),
    refused('an import type', '/repo/app/x/scripts/a.ts', `type B = import('../src/b.js').B`, '../src/b.js'),
    refused(
      'a configured alias from a script',
      '/repo/app/x/scripts/a.ts',
      `import { b } from '~src/b.js'`,
      '~src/b.js',
      aliasOptions,
    ),
    refused(
      'a type assertion folder, not a .tst file',
      '/repo/app/x/test-types/a.ts',
      `import { b } from '../src/b.js'`,
      '../src/b.js',
    ),
    refused(
      'another Storybook file',
      '/repo/app/x/.storybook/main.ts',
      `import { b } from '../src/b.js'`,
      '../src/b.js',
    ),
    refused(
      'a fixture stack reaching the outer src',
      '/repo/app/x/tests/__fixtures__/a/alchemy.run.ts',
      `import { b } from '../../../src/b.js'`,
      '../../../src/b.js',
    ),
    refused(
      'a src nested in another package path',
      '/repo/app/x/src/a.ts',
      `import { b } from '../../y/src/b.js'`,
      '../../y/src/b.js',
    ),
  ],
})
