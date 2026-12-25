import type { CallExpression, Expression, Node } from 'oxc-parser'
import { propertyKeyNameOf, unwrapExpression } from '../ast.js'
import type { ModuleModel, Origin } from '../model.js'
import type { Project } from '../project.js'
import { DECISION_MAKE_PATHS, EFFECT_MACHINE, isExpressionNode, originMatches } from './decision-syntax.js'
import { schemaExportNameOf } from './whole-answer-origins.js'

export interface DecisionShape {
  readonly list: boolean
  readonly singleVariant: boolean
  readonly errorless: boolean
}

const UNKNOWN: DecisionShape = { list: false, singleVariant: false, errorless: false }

interface SchemaShape {
  readonly list: boolean
  readonly variants: number
}

const UNKNOWN_SCHEMA: SchemaShape = { list: false, variants: 2 }
const SINGLE_SCHEMA: SchemaShape = { list: false, variants: 1 }
const LIST_SCHEMA: SchemaShape = { list: true, variants: 1 }

const makeOptionsOf = (model: ModuleModel, declaration: Node): Node | null => {
  if (declaration.type !== 'VariableDeclarator' || declaration.init === null) return null
  const init = unwrapExpression(declaration.init)
  if (init.type !== 'CallExpression') return null
  if (!originMatches(model.originOfExpression(init.callee), EFFECT_MACHINE, DECISION_MAKE_PATHS)) return null
  const argument = init.arguments[0]
  if (argument === undefined || argument.type === 'SpreadElement') return null
  const options = unwrapExpression(argument)
  return options.type === 'ObjectExpression' ? options : null
}

const propertyValue = (options: Node, name: string): Expression | null => {
  if (options.type !== 'ObjectExpression') return null
  for (const property of options.properties) {
    if (property.type !== 'Property') continue
    if (propertyKeyNameOf(property.key, property.computed) !== name) continue
    if (!isExpressionNode(property.value)) return null
    return unwrapExpression(property.value)
  }
  return null
}

const unionShapeOf = (
  project: Project,
  model: ModuleModel,
  call: CallExpression,
  seen: ReadonlySet<string>,
): SchemaShape => {
  const argument = call.arguments[0]
  if (argument === undefined || argument.type === 'SpreadElement') return UNKNOWN_SCHEMA
  const array = unwrapExpression(argument)
  if (array.type !== 'ArrayExpression') return UNKNOWN_SCHEMA
  if (array.elements.length === 0) return UNKNOWN_SCHEMA
  let list = false
  let variants = 0
  let unreadable = false
  for (const element of array.elements) {
    if (element === null || element.type === 'SpreadElement') {
      unreadable = true
      continue
    }
    const shape = shapeOfExpression(project, model, element, seen)
    if (shape.list) list = true
    variants += shape.variants
  }
  if (unreadable) return { list, variants: Math.max(2, variants) }
  return { list, variants }
}

const shapeOfCall = (
  project: Project,
  model: ModuleModel,
  call: CallExpression,
  seen: ReadonlySet<string>,
): SchemaShape => {
  const callee = unwrapExpression(call.callee)
  const name = schemaExportNameOf(model.originOfExpression(callee))
  if (name === 'Union') return unionShapeOf(project, model, call, seen)
  if (name === 'Array' || name === 'NonEmptyArray') return LIST_SCHEMA
  if (name === 'Never') return { list: false, variants: 0 }
  if (name !== null) return SINGLE_SCHEMA
  if (callee.type === 'MemberExpression') {
    return shapeOfExpression(project, model, callee.object, seen)
  }
  return UNKNOWN_SCHEMA
}

const shapeOfOrigin = (
  project: Project,
  origin: Origin,
  seen: ReadonlySet<string>,
): SchemaShape => {
  const name = schemaExportNameOf(origin)
  if (name === 'Never') return { list: false, variants: 0 }
  if (name === 'Array' || name === 'NonEmptyArray') return LIST_SCHEMA
  if (name !== null) return SINGLE_SCHEMA
  if (origin.kind !== 'declaration') return UNKNOWN_SCHEMA
  const key = `${origin.file}#${String(origin.declaration.start)}`
  if (seen.has(key)) return UNKNOWN_SCHEMA
  const next = new Set(seen).add(key)
  const declaration = origin.declaration
  if (declaration.type === 'ClassDeclaration' || declaration.type === 'ClassExpression') return SINGLE_SCHEMA
  if (declaration.type !== 'VariableDeclarator' || declaration.init === null) return UNKNOWN_SCHEMA
  const loaded = project.loadModel(origin.file)
  if (!loaded.ok) return UNKNOWN_SCHEMA
  return shapeOfExpression(project, loaded.model, declaration.init, next)
}

const shapeOfExpression = (
  project: Project,
  model: ModuleModel,
  expression: Expression,
  seen: ReadonlySet<string>,
): SchemaShape => {
  const node = unwrapExpression(expression)
  if (node.type === 'CallExpression') return shapeOfCall(project, model, node, seen)
  return shapeOfOrigin(project, model.originOfExpression(node), seen)
}

const neverOfExpression = (
  project: Project,
  model: ModuleModel,
  expression: Expression,
  seen: ReadonlySet<string>,
): boolean => {
  const node = unwrapExpression(expression)
  if (node.type === 'CallExpression') {
    const name = schemaExportNameOf(model.originOfExpression(unwrapExpression(node.callee)))
    if (name !== 'Union') return false
    const argument = node.arguments[0]
    if (argument === undefined || argument.type === 'SpreadElement') return false
    const array = unwrapExpression(argument)
    if (array.type !== 'ArrayExpression' || array.elements.length === 0) return false
    return array.elements.every((element) =>
      element !== null && element.type !== 'SpreadElement' &&
      neverOfExpression(project, model, element, seen)
    )
  }
  const origin = model.originOfExpression(node)
  if (schemaExportNameOf(origin) === 'Never') return true
  if (origin.kind !== 'declaration') return false
  const key = `${origin.file}#${String(origin.declaration.start)}`
  if (seen.has(key)) return false
  const next = new Set(seen).add(key)
  if (origin.declaration.type !== 'VariableDeclarator' || origin.declaration.init === null) return false
  const loaded = project.loadModel(origin.file)
  if (!loaded.ok) return false
  return neverOfExpression(project, loaded.model, origin.declaration.init, next)
}

export const readDecisionShape = (project: Project, origin: Origin): DecisionShape => {
  if (origin.kind !== 'declaration') return UNKNOWN
  const loaded = project.loadModel(origin.file)
  if (!loaded.ok) return UNKNOWN
  const options = makeOptionsOf(loaded.model, origin.declaration)
  if (options === null) return UNKNOWN
  const decision = propertyValue(options, 'decision')
  const error = propertyValue(options, 'error')
  const shape = decision === null ? UNKNOWN_SCHEMA : shapeOfExpression(project, loaded.model, decision, new Set())
  return {
    list: shape.list,
    singleVariant: !shape.list && shape.variants === 1,
    errorless: error !== null && neverOfExpression(project, loaded.model, error, new Set()),
  }
}
