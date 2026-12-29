/// <reference types="node" />

import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { basename, relative } from 'node:path'
import { meta } from './scripts-export-nothing.config.js'

export type MessageIds = 'scriptExports'

const nameOf = (node: ESTree.Node): string => {
  if ('id' in node && node.id !== null && node.id !== undefined && 'name' in node.id) return String(node.id.name)
  return 'a declaration'
}

const exportedBy = (node: ESTree.ExportNamedDeclaration): string => {
  if (node.declaration !== null) {
    return node.declaration.type === 'VariableDeclaration'
      ? node.declaration.declarations.map(({ id }) => id.type === 'Identifier' ? id.name : 'a pattern').join(', ')
      : nameOf(node.declaration)
  }
  return node.specifiers.map(({ exported }) => exported.type === 'Identifier' ? exported.name : exported.value).join(
    ', ',
  )
}

/** The path as a shell in the linted package's folder names it, and the part below its `scripts/`. */
const placeOf = (context: Context) => {
  const file = relative(context.cwd, context.filename).replaceAll('\\', '/')
  const rest = /(?:^|\/)scripts\/(.+)$/.exec(file)?.[1] ?? ''
  return { file, rest }
}

export const scriptsExportNothing = defineRule({
  meta,
  create(context: Context) {
    const { file, rest } = placeOf(context)
    if (rest === '') return {}
    const stem = basename(file).replace(/\.[cm]?[jt]sx?$/, '')
    const refuse = (node: ESTree.Node, names: string) => {
      context.report({ node, messageId: 'scriptExports', data: { file, names, stem } })
    }
    return {
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        // `export {}` only makes a file a module.
        if (node.declaration !== null || node.specifiers.length > 0 || node.source !== null) {
          refuse(node, exportedBy(node))
        }
      },
      ExportDefaultDeclaration(node: ESTree.ExportDefaultDeclaration) {
        refuse(node, 'default')
      },
      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        refuse(node, '*')
      },
      TSExportAssignment(node: ESTree.TSExportAssignment) {
        refuse(node, 'export =')
      },
    }
  },
})
