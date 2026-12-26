import type { Node, Statement } from 'oxc-parser'
import { exportNameOf } from '../ast.js'
import type { ModuleModel } from '../model.js'
import { publicFilesOf } from '../public-files.js'
import { type Readers, readersIn } from '../readers.js'
import type { PackageRule, RuleContext } from '../rule.js'
import { SchemaExpressions } from '../schema-expression.js'
import type { Finding } from '../types.js'
import { mentionsIn } from './mentions.js'
import { groupsOf } from './unrelated-exports.js'

/** Whether every statement declares a type or a schema; a private declaration may also hold a plain value. */
const declaresOnlyShapes = (model: ModuleModel, context: RuleContext): boolean => {
  const schemas = new SchemaExpressions(context.project)
  const exported = new Set(
    model.program.body.flatMap((statement) =>
      statement.type === 'ExportNamedDeclaration'
        ? statement.specifiers.map((specifier) => exportNameOf(specifier.local))
        : []
    ),
  )
  const isShape = (node: Node, isExported: boolean): boolean => {
    if (node.type === 'TSTypeAliasDeclaration' || node.type === 'TSInterfaceDeclaration') return true
    if (node.type === 'ClassDeclaration') {
      return node.superClass !== null && node.body.body.length === 0 && node.decorators.length === 0 &&
        schemas.isSchema(model, node.superClass)
    }
    if (node.type !== 'VariableDeclaration' || node.kind !== 'const') return false
    return node.declarations.every(({ id, init }) => {
      if (id.type !== 'Identifier' || init === null) return false
      return schemas.isSchema(model, init) ||
        (!isExported && !exported.has(id.name) && schemas.isValue(model, init))
    })
  }
  const isAllowed = (statement: Statement): boolean => {
    if (statement.type === 'ImportDeclaration') return statement.specifiers.length > 0
    if (statement.type !== 'ExportNamedDeclaration') return isShape(statement, false)
    if (statement.declaration !== null) return isShape(statement.declaration, true)
    return statement.source === null
  }
  return model.program.body.every(isAllowed)
}

/** The specifiers a file imports values from. */
const valueImportsOf = (model: ModuleModel): readonly string[] =>
  model.program.body.flatMap((statement) =>
    statement.type === 'ImportDeclaration' && statement.importKind !== 'type' &&
      statement.specifiers.some((specifier) => specifier.type !== 'ImportSpecifier' || specifier.importKind !== 'type')
      ? [statement.source.value]
      : []
  )

/** The files that only declare shapes, and whose value imports in the package lead to such files alone. */
const shapeFilesOf = (readers: Readers): ReadonlySet<string> => {
  const shapes = new Set<string>()
  for (const [file, { model, context }] of readers.files) {
    if (!/\.d\.[cm]?ts$/.test(file) && declaresOnlyShapes(model, context)) shapes.add(file)
  }
  const importsOther = (file: string): boolean => {
    const model = readers.files.get(file)?.model
    return model !== undefined && valueImportsOf(model).some((specifier) => {
      const imported = readers.importedFile(specifier, file)
      return imported !== undefined && !shapes.has(imported)
    })
  }
  let left = [...shapes].filter(importsOther)
  while (left.length > 0) {
    for (const file of left) shapes.delete(file)
    left = [...shapes].filter(importsOther)
  }
  return shapes
}

/**
 * Whether a declaration of `reader` names something it imports from `file`. A reader that takes the file as a
 * namespace needs it to stay a file.
 */
const buildsOn = (readers: Readers, reader: string, file: string): boolean => {
  const model = readers.files.get(reader)?.model
  if (model === undefined) return false
  const leadsToFile = (specifier: string): boolean => readers.importedFile(specifier, reader) === file
  const bindings = model.imports.filter((binding) => leadsToFile(binding.source))
  const isNamespace = bindings.some((binding) => binding.importKind === 'namespace') ||
    model.program.body.some((statement) =>
      statement.type === 'ExportAllDeclaration' && statement.exported !== null && leadsToFile(statement.source.value)
    )
  if (isNamespace) return false
  const names = new Set(bindings.map((binding) => binding.localName))
  let found = false
  for (const { variable, declarationNode } of model.topDeclarations) {
    mentionsIn(model, variable ?? declarationNode, (name) => {
      found ||= names.has(name)
    })
  }
  return found
}

export const singleReaderShapeRule: PackageRule = {
  id: 'single-reader-shape',
  check(programs) {
    const project = programs[0]?.project
    if (project === undefined) return []
    const readers = readersIn(programs)
    const resolvers = programs.map((program) => program.project.resolver)
    const open = publicFilesOf(readers, project.rootDir, resolvers)
    if (open === null) return []
    const joined = new Map<string, string>()
    for (const file of shapeFilesOf(readers)) {
      const [reader, second] = readers.readersOf(file)
      const model = readers.files.get(file)?.model
      if (reader === undefined || second !== undefined || open.has(file) || model === undefined) continue
      // Of two such files that read only each other, one stays.
      if (joined.get(reader) === file) continue
      if (groupsOf(model).groups.length === 1 && buildsOn(readers, reader, file)) joined.set(file, reader)
    }
    const pathOf = (file: string): string => project.relativeOf(readers.files.get(file)?.model.file ?? file)
    const findings: Finding[] = []
    for (const [file, reader] of joined) {
      const name = `\`${pathOf(reader)}\``
      const how = readers.passesOn(reader).has(file)
        ? `exporting only what ${name} re-exports today`
        : 'without `export`'
      findings.push({
        file: pathOf(file),
        line: 1,
        column: 1,
        rule: 'single-reader-shape',
        found: `only ${name} reads this file, which declares only types and schemas`,
        fix: `move its declarations into ${name} ${how}, drop the import, and delete this file`,
      })
    }
    return findings
  },
}
