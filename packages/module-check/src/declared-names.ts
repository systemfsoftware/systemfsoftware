import type { Node } from 'oxc-parser'
import { collectNames } from './patterns.js'

/** Each name a statement declares, with the node that declares it. */
export const declaredNamesOf = (declaration: Node): readonly (readonly [string, Node])[] => {
  if (declaration.type === 'VariableDeclaration') {
    return declaration.declarations.flatMap((declarator) => {
      const names: string[] = []
      collectNames(declarator.id, names)
      return names.map((name) => [name, declarator] as const)
    })
  }
  if (
    declaration.type === 'FunctionDeclaration' || declaration.type === 'TSDeclareFunction' ||
    declaration.type === 'ClassDeclaration' || declaration.type === 'TSTypeAliasDeclaration' ||
    declaration.type === 'TSInterfaceDeclaration' || declaration.type === 'TSEnumDeclaration' ||
    declaration.type === 'TSModuleDeclaration' || declaration.type === 'TSImportEqualsDeclaration'
  ) {
    const name = declaration.id?.type === 'Identifier' ? declaration.id.name : undefined
    return name === undefined ? [] : [[name, declaration]]
  }
  return []
}
