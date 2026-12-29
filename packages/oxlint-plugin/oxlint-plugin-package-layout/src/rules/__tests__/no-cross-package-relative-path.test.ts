import { dirname, resolve } from 'node:path'
import { noCrossPackageRelativePath } from '../no-cross-package-relative-path.js'
import { createRuleTester } from './_tester.js'

const pluginRoot = resolve(import.meta.dirname, '../../..')
const repoRoot = resolve(pluginRoot, '../../..')
const fileIn = (root: string, relativePath: string): string => resolve(root, relativePath)
const slash = (path: string): string => path.replaceAll('\\', '/')
const targetOf = (filename: string, specifier: string): string => slash(resolve(dirname(filename), specifier))

const sourceFile = fileIn(pluginRoot, 'src/example.ts')
const scriptFile = fileIn(pluginRoot, 'scripts/example.ts')
const configFile = fileIn(pluginRoot, 'vitest.config.ts')
const rootFile = fileIn(repoRoot, 'scripts/hooks/example.ts')

createRuleTester().run('no-cross-package-relative-path', noCrossPackageRelativePath, {
  valid: [
    {
      name: 'Should_Pass_When_RelativeUrlStaysInsideThePackage',
      filename: sourceFile,
      code: `const manifest = new URL('./package.json', import.meta.url)`,
    },
    {
      name: 'Should_Pass_When_RelativeUrlMovesWithinAPackageSubdirectory',
      filename: fileIn(pluginRoot, 'scripts/share-assets-sources.ts'),
      code: `const asset = new URL('../src/x.ts', import.meta.url)`,
    },
    {
      name: 'Should_Pass_When_UrlHasAnotherBase',
      filename: sourceFile,
      code: `const share = new URL('../share-cards.json', dir)`,
    },
    {
      name: 'Should_Pass_When_UrlHasAScheme',
      filename: sourceFile,
      code: `const external = new URL('https://example.com/x', import.meta.url)`,
    },
    {
      name: 'Should_Pass_When_DynamicTailStaysInsideThePackage',
      filename: fileIn(pluginRoot, 'src/worker-bundle.ts'),
      code: `const sourceOf = (path: string) => new URL(\`../src/\${path}\`, import.meta.url).pathname`,
    },
    {
      name: 'Should_Pass_When_NestedAnchorHeadedTemplateStaysInsideThePackage',
      filename: fileIn(pluginRoot, 'src/run/run-config.ts'),
      code: `const file = \`\${import.meta.dirname}/../../config.env\``,
    },
    {
      name: 'Should_Pass_When_RepoRootFileUsesRepoRoot',
      filename: rootFile,
      code: `
        import { dirname, resolve } from 'node:path'
        import { fileURLToPath } from 'node:url'
        const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
      `,
    },
    {
      name: 'Should_Pass_When_UrlParsesRequestWithoutImportMeta',
      filename: sourceFile,
      code: `
        const origin = new URL(request.url).origin
        const bare = new URL(href)
      `,
    },
    {
      name: 'Should_Pass_When_JoinFromThePackageRootStaysInside',
      filename: scriptFile,
      code: `
        import { join } from 'node:path'
        const packageRoot = new URL('..', import.meta.url).pathname
        const output = join(packageRoot, 'src/names.generated.ts')
      `,
    },
    {
      name: 'Should_Pass_When_FileIsEmpty',
      filename: sourceFile,
      code: ``,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_RelativeUrlClimbsOutOfThePackage',
      filename: sourceFile,
      code: `
        const main = new URL('../../../other-package/src/worker.ts', import.meta.url).pathname
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: {
          specifier: '../../../other-package/src/worker.ts',
          target: targetOf(sourceFile, '../../../other-package/src/worker.ts'),
        },
      }],
    },
    {
      name: 'Should_Report_When_PackageRootConfigReachesTheRepoRoot',
      filename: configFile,
      code: `const workspaceRoot = fileURLToPath(new URL('../..', import.meta.url))`,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../..', target: targetOf(configFile, '../..') },
      }],
    },
    {
      name: 'Should_Report_When_ConfigFilePointsAtASiblingPackageThroughARelativeUrl',
      filename: configFile,
      code: `const shared = new URL('../sibling-package/src/config.ts', import.meta.url)`,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: {
          specifier: '../sibling-package/src/config.ts',
          target: targetOf(configFile, '../sibling-package/src/config.ts'),
        },
      }],
    },
    {
      name: 'Should_Report_When_FileUrlToPathWrapsAnEscapingUrl',
      filename: sourceFile,
      code: `
        import { fileURLToPath } from 'node:url'
        const other = fileURLToPath(new URL('../../other/x.ts', import.meta.url))
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../other/x.ts', target: targetOf(sourceFile, '../../other/x.ts') },
      }],
    },
    {
      name: 'Should_Report_When_UrlUsesATemplateLiteral',
      filename: sourceFile,
      code: 'const escape = new URL(`../../..`, import.meta.url)',
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../..', target: targetOf(sourceFile, '../../..') },
      }],
    },
    {
      name: 'Should_Report_When_JoinUsesALocalAnchorAlias',
      filename: sourceFile,
      code: `
        import { join } from 'node:path'
        const here = import.meta.dirname!
        const other = join(here, '../../other/x')
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../other/x', target: targetOf(sourceFile, '../../other/x') },
      }],
    },
    {
      name: 'Should_Report_When_JoinAnchorsOnImportMetaDirname',
      filename: sourceFile,
      code: `
        import { join } from 'node:path'
        const other = join(import.meta.dirname, '../../other/x')
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../other/x', target: targetOf(sourceFile, '../../other/x') },
      }],
    },
    {
      name: 'Should_Report_When_ResolveAnchorsOnDirnameOfFileUrlToPath',
      filename: sourceFile,
      code: `
        import { dirname, resolve } from 'node:path'
        import { fileURLToPath } from 'node:url'
        const other = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../..', target: targetOf(sourceFile, '../..') },
      }],
    },
    {
      name: 'Should_Report_When_PathNamespaceJoinEscapes',
      filename: sourceFile,
      code: `
        import * as path from 'node:path'
        const other = path.join(import.meta.dirname, '../../other/x')
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../other/x', target: targetOf(sourceFile, '../../other/x') },
      }],
    },
    {
      name: 'Should_Report_When_UrlNamespaceFileURLToPathWrapsAnEscapingUrl',
      filename: sourceFile,
      code: `
        import * as url from 'node:url'
        const other = url.fileURLToPath(new URL('../../other/x.ts', import.meta.url))
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../other/x.ts', target: targetOf(sourceFile, '../../other/x.ts') },
      }],
    },
    {
      name: 'Should_Report_When_JoinAnchorsOnFileUrlToPathOfDot',
      filename: sourceFile,
      code: `
        import { join } from 'node:path'
        import { fileURLToPath } from 'node:url'
        const base = fileURLToPath(new URL('.', import.meta.url))
        const other = join(base, '../../other/x')
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../other/x', target: targetOf(sourceFile, '../../other/x') },
      }],
    },
    {
      name: 'Should_Report_When_JoinLeavesFromThePathnameOfThePackageRoot',
      filename: scriptFile,
      code: `
        import { join } from 'node:path'
        const packageRoot = new URL('..', import.meta.url).pathname
        const shared = join(packageRoot, '../../shared/schema')
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../shared/schema', target: slash(resolve(pluginRoot, '../../shared/schema')) },
      }],
    },
    {
      name: 'Should_Report_When_JoinLeavesFromTheFilePathOfThePackageRoot',
      filename: scriptFile,
      code: `
        import { join } from 'node:path'
        import { fileURLToPath } from 'node:url'
        const packageRoot = fileURLToPath(new URL('../', import.meta.url))
        const other = join(packageRoot, 'src', '../../other')
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: 'src/../../other', target: slash(resolve(pluginRoot, '../other')) },
      }],
    },
    {
      name: 'Should_Report_When_TemplateLeavesFromThePackageRoot',
      filename: scriptFile,
      code: `const other = \`\${new URL('..', import.meta.url).pathname}/../other\``,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../other', target: slash(resolve(pluginRoot, '../other')) },
      }],
    },
    {
      name: 'Should_Report_When_AnchorHeadedTemplateEscapes',
      filename: sourceFile,
      code: `const other = \`\${import.meta.dirname}/../../x\``,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../x', target: targetOf(sourceFile, '../../x') },
      }],
    },
    {
      name: 'Should_Report_When_AnchorHeadedConcatenationEscapes',
      filename: sourceFile,
      code: `const other = import.meta.dirname + '/../../x'`,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../x', target: targetOf(sourceFile, '../../x') },
      }],
    },
    {
      name: 'Should_Report_When_RepoRootFileEscapesTheRepoRoot',
      filename: rootFile,
      code: `const outside = new URL('../../../outside.txt', import.meta.url)`,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../../outside.txt', target: targetOf(rootFile, '../../../outside.txt') },
      }],
    },
    {
      name: 'Should_Report_When_JoinEscapesBeforeADynamicSegment',
      filename: sourceFile,
      code: `
        import { join } from 'node:path'
        const other = join(import.meta.dirname, '../../other', dynamic)
      `,
      errors: [{
        messageId: 'crossPackageRelativePath',
        data: { specifier: '../../other', target: targetOf(sourceFile, '../../other') },
      }],
    },
  ],
})
