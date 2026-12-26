import type { Node, Program, Statement } from 'oxc-parser'
import { exportNameOf } from '../ast.js'
import type { ModuleModel } from '../model.js'
import type { ImportBinding } from '../module-declarations.js'
import { collectNames } from '../patterns.js'
import type { Rule } from '../rule.js'
import type { Finding } from '../types.js'
import { mentionsIn } from './mentions.js'

/** One top-level declaration (a value and a type of one name are one), or one re-export. */
interface Point {
  /** The names it is exported under; empty for a private helper. */
  readonly exportedAs: { readonly name: string; readonly node: Node }[]
  readonly declarations: Node[]
  /** For a re-export: whether it passes on what this import brings in. */
  readonly passesOn: ((binding: ImportBinding) => boolean) | null
}

/** Each name a statement declares, with the node whose references belong to that name. */
const declaredBy = (node: Node): readonly (readonly [string, Node])[] => {
  if (node.type === 'VariableDeclaration') {
    return node.declarations.flatMap((declarator) => {
      const names: string[] = []
      collectNames(declarator.id, names)
      return names.map((name) => [name, declarator] as const)
    })
  }
  if (
    node.type === 'FunctionDeclaration' || node.type === 'TSDeclareFunction' || node.type === 'ClassDeclaration' ||
    node.type === 'TSTypeAliasDeclaration' || node.type === 'TSInterfaceDeclaration' ||
    node.type === 'TSEnumDeclaration'
  ) {
    return node.id === null ? [] : [[node.id.name, node]]
  }
  // `declare module 'x'` and `declare global` augment someone else's names.
  if (node.type === 'TSModuleDeclaration') {
    let id: Node = node.id
    while (id.type === 'TSQualifiedName') id = id.left
    return id.type === 'Identifier' && node.kind !== 'global' ? [[id.name, node]] : []
  }
  if (node.type === 'TSImportEqualsDeclaration' && node.moduleReference.type !== 'TSExternalModuleReference') {
    return [[node.id.name, node]]
  }
  return []
}

const pointsOf = (model: ModuleModel, program: Program): { points: Point[]; byName: Map<string, Point> } => {
  const points: Point[] = []
  const byName = new Map<string, Point>()
  const add = (passesOn: Point['passesOn']): Point => {
    const point: Point = { exportedAs: [], declarations: [], passesOn }
    points.push(point)
    return point
  }
  const byNode = new Map<Node, Point>()
  const declare = (name: string, node: Node): Point => {
    // The names one declarator destructures share it, so they are one point.
    const point = byName.get(name) ?? byNode.get(node) ?? add(null)
    byName.set(name, point)
    if (!byNode.has(node)) {
      byNode.set(node, point)
      point.declarations.push(node)
    }
    return point
  }
  const exportAs = (point: Point, name: string, node: Node): void => {
    if (!point.exportedAs.some((exported) => exported.name === name)) point.exportedAs.push({ name, node })
  }
  /** `export { local as name }`: a declaration of this file, or an import passed on. */
  const exportLocal = (local: string, name: string, node: Node): void => {
    const declared = byName.get(local)
    if (declared !== undefined) return exportAs(declared, name, node)
    const imported = model.imports.find((binding) => binding.localName === local)
    if (imported === undefined) return
    exportAs(
      add((binding) => binding.source === imported.source && binding.importedName === imported.importedName),
      name,
      node,
    )
  }

  const deferred: Statement[] = []
  for (const statement of program.body) {
    if (statement.type === 'ExportNamedDeclaration') {
      if (statement.declaration === null) deferred.push(statement)
      else {
        for (const [name, node] of declaredBy(statement.declaration)) exportAs(declare(name, node), name, node)
      }
      continue
    }
    if (statement.type === 'ExportDefaultDeclaration') {
      const declaration = statement.declaration
      const named = declaredBy(declaration)
      if (named.length > 0) {
        for (const [name, node] of named) exportAs(declare(name, node), 'default', node)
      } else if (declaration.type === 'Identifier') deferred.push(statement)
      else exportAs(declare('default', declaration), 'default', declaration)
      continue
    }
    if (statement.type === 'TSExportAssignment') {
      if (statement.expression.type === 'Identifier') deferred.push(statement)
      else exportAs(declare('default', statement.expression), 'export =', statement)
      continue
    }
    if (statement.type === 'ExportAllDeclaration') {
      deferred.push(statement)
      continue
    }
    for (const [name, node] of declaredBy(statement)) declare(name, node)
  }

  // Exports by name come last: they may name a declaration further down.
  for (const statement of deferred) {
    if (statement.type === 'ExportDefaultDeclaration' && statement.declaration.type === 'Identifier') {
      exportLocal(statement.declaration.name, 'default', statement.declaration)
    } else if (statement.type === 'TSExportAssignment' && statement.expression.type === 'Identifier') {
      exportLocal(statement.expression.name, 'export =', statement)
    } else if (statement.type === 'ExportAllDeclaration') {
      const source = statement.source.value
      const name = statement.exported === null ? `* from '${source}'` : exportNameOf(statement.exported)
      exportAs(add((binding) => binding.source === source), name, statement)
    } else if (statement.type === 'ExportNamedDeclaration') {
      const source = statement.source?.value
      for (const specifier of statement.specifiers) {
        const local = exportNameOf(specifier.local)
        const name = exportNameOf(specifier.exported)
        if (source === undefined) exportLocal(local, name, specifier)
        else exportAs(add((binding) => binding.source === source && binding.importedName === local), name, specifier)
      }
    }
  }
  return { points, byName }
}

/** A declaration that only renames an import: `type A = B`, `type A = typeof b`, `const A = b`. */
const aliasesImport = (node: Node, imports: ReadonlyMap<string, ImportBinding>): boolean => {
  const imported = (name: Node): boolean => {
    if (name.type === 'Identifier') return imports.has(name.name)
    const namespace = name.type === 'TSQualifiedName'
      ? name.left
      : name.type === 'MemberExpression' && !name.computed
      ? name.object
      : null
    return namespace?.type === 'Identifier' && imports.get(namespace.name)?.importKind === 'namespace'
  }
  if (node.type === 'VariableDeclarator') {
    return node.id.type === 'Identifier' && node.init !== null && imported(node.init)
  }
  if (node.type !== 'TSTypeAliasDeclaration' || node.typeParameters !== null) return false
  const type = node.typeAnnotation
  if (type.type === 'TSTypeReference') return type.typeArguments === null && imported(type.typeName)
  return type.type === 'TSTypeQuery' && type.typeArguments === null && imported(type.exprName)
}

interface Groups {
  readonly groups: readonly (readonly Point['exportedAs'][number][])[]
  /** Every declaration of the file only renames an import. */
  readonly onlyAliases: boolean
}

export const groupsOf = (model: ModuleModel): Groups => {
  const { points, byName } = pointsOf(model, model.program)
  // A file that only re-exports declares nothing, so it has no groups.
  if (points.every((point) => point.passesOn !== null)) return { groups: [], onlyAliases: false }

  const parents = new Map<Point, Point>()
  const rootOf = (point: Point): Point => {
    const parent = parents.get(point)
    if (parent === undefined) return point
    const root = rootOf(parent)
    parents.set(point, root)
    return root
  }
  const join = (left: Point, right: Point): void => {
    const from = rootOf(left)
    const to = rootOf(right)
    if (from !== to) parents.set(from, to)
  }

  const imports = new Map(model.imports.map((binding) => [binding.localName, binding]))
  const reexports = points.filter((point) => point.passesOn !== null)
  for (const point of points) {
    const refer = (name: string): void => {
      const declared = byName.get(name)
      if (declared !== undefined) return join(point, declared)
      const binding = imports.get(name)
      if (binding === undefined) return
      for (const reexport of reexports) {
        if (reexport.passesOn?.(binding) === true) join(point, reexport)
      }
    }
    for (const declaration of point.declarations) mentionsIn(model, declaration, refer)
  }

  const groups = new Map<Point, Point['exportedAs'][number][]>()
  for (const point of points) {
    if (point.exportedAs.length === 0) continue
    const root = rootOf(point)
    groups.set(root, [...(groups.get(root) ?? []), ...point.exportedAs])
  }
  const byPosition = [...groups.values()].map((group) =>
    group.sort((left, right) => left.node.start - right.node.start)
  )
  return {
    groups: byPosition.sort((left, right) => (left[0]?.node.start ?? 0) - (right[0]?.node.start ?? 0)),
    onlyAliases: points.every((point) => point.declarations.every((node) => aliasesImport(node, imports))),
  }
}

/** Joining comes first: alternatives of one thing belong together, not in a file each. */
const splitFor = (listed: readonly string[]): string => {
  const moved = listed.slice(1)
  const where = moved.length === 1
    ? `${moved[0] ?? ''} to its own file`
    : `${moved.slice(0, -1).join(', ')} and ${moved.at(-1) ?? ''} to their own files`
  return 'if these groups are alternatives of one thing (the errors or outcomes of one operation, the states of ' +
    'one value), join them in one exported union; if they are not, give each group its own file named for what ' +
    `it holds: keep ${listed[0] ?? ''} in this file and move ${where}`
}

const PLAIN_REEXPORT = 'these declarations only rename imports: write each as a plain re-export, ' +
  '`export { Imported as A } from "..."` (`export type` for a type), which passes; ' +
  '`type A = typeof Imported` of a value instead needs `export type A = typeof import("...").Imported`'

export const unrelatedExportsRule: Rule = {
  id: 'unrelated-exports',
  check(context) {
    const findings: Finding[] = []
    for (const model of context.files) {
      const { groups, onlyAliases } = groupsOf(model)
      const second = groups[1]?.[0]
      if (second === undefined) continue
      const listed = groups.map((group) => `(${group.map((exported) => `\`${exported.name}\``).join(', ')})`)
      const position = model.positionAt(second.node.start)
      findings.push({
        file: context.project.relativeOf(model.file),
        line: position.line,
        column: position.column,
        rule: 'unrelated-exports',
        found: `${String(groups.length)} groups of exports that name nothing of each other: ${listed.join(', ')}`,
        fix: onlyAliases ? PLAIN_REEXPORT : splitFor(listed),
      })
    }
    return findings
  },
}
