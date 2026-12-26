import type { Expression, Node } from 'oxc-parser'
import { unwrapExpression } from './ast.js'
import type { ModelLoader, ModuleModel } from './model.js'

/** Tells an expression that only builds a schema or a plain value from one that holds code of its own. */
export class SchemaExpressions {
  private readonly loader: ModelLoader
  private readonly inProgress = new Set<Node>()

  constructor(loader: ModelLoader) {
    this.loader = loader
  }

  /** An expression made of calls into Effect's `Schema*` modules, over plain values. */
  isSchema(model: ModuleModel, expression: Expression): boolean {
    const node = unwrapExpression(expression)
    if (node.type === 'CallExpression') {
      return this.makesSchema(model, node.callee) &&
        node.arguments.every((argument) =>
          argument.type === 'SpreadElement' ? this.isValue(model, argument.argument) : this.isValue(model, argument)
        )
    }
    if (node.type !== 'Identifier' && node.type !== 'MemberExpression') return false
    const origin = model.originOfExpression(node)
    if (origin.kind === 'library') {
      return origin.packageName === 'effect' &&
        (origin.subpath === '' ? origin.path[0] ?? '' : origin.subpath).startsWith('Schema')
    }
    if (origin.kind !== 'declaration' || this.inProgress.has(origin.declaration)) return false
    const { declaration } = origin
    const value = declaration.type === 'VariableDeclarator'
      ? declaration.init
      : declaration.type === 'ClassDeclaration'
      ? declaration.superClass
      : null
    const loaded = this.loader.loadModel(origin.file)
    if (value === null || !loaded.ok) return false
    this.inProgress.add(declaration)
    const result = this.isSchema(loaded.model, value)
    this.inProgress.delete(declaration)
    return result
  }

  /** `Schema.x`, `someSchema.x`, `pipe` over a schema, or a call that returned such a maker. */
  private makesSchema(model: ModuleModel, expression: Expression): boolean {
    const callee = unwrapExpression(expression)
    if (this.isSchema(model, callee)) return true
    if (callee.type === 'MemberExpression' && !callee.computed) return this.isSchema(model, callee.object)
    const origin = model.originOfExpression(callee)
    return origin.kind === 'library' && origin.packageName === 'effect' && origin.path.at(-1) === 'pipe'
  }

  /** A schema, a literal, a name, or an object, array or template of these. */
  isValue(model: ModuleModel, expression: Expression): boolean {
    const node = unwrapExpression(expression)
    switch (node.type) {
      case 'Literal':
      case 'Identifier':
        return true
      case 'MemberExpression':
        return this.isValue(model, node.object) && (!node.computed || this.isValue(model, node.property))
      case 'UnaryExpression':
        return node.operator !== 'delete' && this.isValue(model, node.argument)
      case 'TemplateLiteral':
        return node.expressions.every((part) => this.isValue(model, part))
      case 'ArrayExpression':
        return node.elements.every((element) =>
          element === null || this.isValue(model, element.type === 'SpreadElement' ? element.argument : element)
        )
      case 'ObjectExpression':
        return node.properties.every((property) =>
          property.type === 'SpreadElement'
            ? this.isValue(model, property.argument)
            : property.kind === 'init' && this.isValue(model, property.value) &&
              (!property.computed || property.key.type === 'PrivateIdentifier' || this.isValue(model, property.key))
        )
      default:
        return this.isSchema(model, node)
    }
  }
}
