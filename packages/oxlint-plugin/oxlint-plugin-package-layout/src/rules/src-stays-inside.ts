/// <reference types="node" />

import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Effect, Schema as S } from 'effect'
import { dirname, resolve } from 'node:path'
import { meta, Options } from './src-stays-inside.config.js'

export type MessageIds = 'srcFromOutside'

const decodeOptions = (input: unknown): S.Schema.Type<typeof Options> =>
  Effect.runSync(Effect.orDie(S.decodeUnknownEffect(Options)(input)))

// Each tool fixes these files' place: tstyche's type assertions live in test-types/, and Storybook takes its
// configuration directory's parent as the test root.
const TOOL_PLACED = /(\.tst\.ts|\/\.storybook\/preview\.tsx)$/

const segmentsOf = (path: string): ReadonlyArray<string> => path.replaceAll('\\', '/').split('/')

// Whether `target` passes through a `src` directory that does not also hold `importer`.
const reachesIntoSrc = (importer: ReadonlyArray<string>, target: ReadonlyArray<string>): boolean =>
  target.some((segment, index) =>
    segment === 'src' && !target.slice(0, index + 1).every((part, at) => importer[at] === part)
  )

const specifierReaches = (
  filename: string,
  specifier: string,
  aliasPrefixes: ReadonlyArray<string>,
): boolean => {
  if (aliasPrefixes.some((prefix) => prefix.length > 0 && specifier.startsWith(prefix))) {
    return !segmentsOf(filename).slice(0, -1).includes('src')
  }
  if (!specifier.startsWith('.')) return false
  const file = resolve(filename)
  return reachesIntoSrc(segmentsOf(file), segmentsOf(resolve(dirname(file), specifier)))
}

export const srcStaysInside = defineRule({
  meta,
  create(context: Context) {
    const filename = context.filename.replaceAll('\\', '/')
    if (TOOL_PLACED.test(filename)) return {}
    const options = decodeOptions(context.options[0] ?? {})
    const aliasPrefixes = options.aliasPrefixes
    const check = (source: ESTree.Node | null | undefined) => {
      if (source === null || source === undefined) return
      if (source.type !== 'Literal' || typeof source.value !== 'string') return
      if (specifierReaches(filename, source.value, aliasPrefixes)) {
        context.report({ node: source, messageId: 'srcFromOutside', data: { specifier: source.value } })
      }
    }
    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        check(node.source)
      },
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        check(node.source)
      },
      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        check(node.source)
      },
      ImportExpression(node: ESTree.ImportExpression) {
        check(node.source)
      },
      TSImportType(node: ESTree.TSImportType) {
        check(node.source)
      },
    }
  },
})
