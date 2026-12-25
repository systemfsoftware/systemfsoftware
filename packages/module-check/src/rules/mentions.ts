import type { JSXElementName, Node } from 'oxc-parser'
import { childNodesOf } from '../ast.js'
import type { ModuleModel } from '../model.js'

/** The names `infer` introduces in an `extends` clause; a conditional nested in it keeps its own. */
const inferredIn = (node: Node): readonly string[] => {
  if (node.type === 'TSConditionalType') return []
  const own = node.type === 'TSInferType' ? [node.typeParameter.name.name] : []
  return [...own, ...childNodesOf(node).flatMap(inferredIn)]
}

const decoratorsOf = (node: Node): readonly Node[] => 'decorators' in node ? node.decorators ?? [] : []

/**
 * Calls `refer` with each name of this file or of its imports that `root` mentions, as a value or as a
 * type. A local binding that shadows the name is not a mention.
 */
export const mentionsIn = (model: ModuleModel, root: Node, refer: (name: string) => void): void => {
  const referType = (name: Node, shadowed: ReadonlySet<string>): void => {
    let head: Node = name
    for (;;) {
      if (head.type === 'TSQualifiedName') head = head.left
      else if (head.type === 'MemberExpression') head = head.object
      else break
    }
    if (head.type === 'Identifier' && !shadowed.has(head.name)) refer(head.name)
  }

  // A JSX tag is its own node type, so scope analysis records nothing for it; lower-case tags are HTML.
  const referTag = (tag: JSXElementName): void => {
    if (tag.type === 'JSXIdentifier') {
      if (!/^[a-z]/.test(tag.name)) refer(tag.name)
      return
    }
    if (tag.type !== 'JSXMemberExpression') return
    let object = tag.object
    while (object.type === 'JSXMemberExpression') object = object.object
    refer(object.name)
  }

  const visit = (node: Node, outer: ReadonlySet<string>): void => {
    let shadowed = outer
    if ('typeParameters' in node && node.typeParameters?.type === 'TSTypeParameterDeclaration') {
      shadowed = new Set([...outer, ...node.typeParameters.params.map((parameter) => parameter.name.name)])
    }
    // TypeScript resolves a class declaration's decorator outside the class's type parameters, and a parameter's
    // decorator outside its method's. The walk below meets them again with more names hidden and adds nothing.
    const outside = node.type === 'ClassDeclaration'
      ? decoratorsOf(node)
      : 'params' in node
      ? node.params.flatMap(decoratorsOf)
      : []
    for (const decorator of outside) visit(decorator, outer)
    const inner = (child: Node): void => visit(child, shadowed)
    const annotations = (child: Node): void => {
      if (child.type === 'TSTypeAnnotation') inner(child)
      else for (const grandchild of childNodesOf(child)) annotations(grandchild)
    }
    switch (node.type) {
      case 'Identifier': {
        const binding = model.bindingOf(node)
        if (binding !== null && binding.kind !== 'inner') refer(binding.name)
        break
      }
      case 'TSTypeReference':
        referType(node.typeName, shadowed)
        if (node.typeArguments !== null) inner(node.typeArguments)
        return
      case 'TSTypeQuery':
        if (node.exprName.type === 'TSImportType') inner(node.exprName)
        else referType(node.exprName, shadowed)
        if (node.typeArguments !== null) inner(node.typeArguments)
        return
      case 'TSClassImplements':
      case 'TSInterfaceHeritage':
        referType(node.expression, shadowed)
        if (node.typeArguments !== null) inner(node.typeArguments)
        return
      case 'JSXOpeningElement':
        referTag(node.name)
        if (node.typeArguments !== null && node.typeArguments !== undefined) inner(node.typeArguments)
        for (const attribute of node.attributes) inner(attribute)
        return
      // In a type, a parameter's name is only a label: it mentions nothing.
      case 'TSFunctionType':
      case 'TSConstructorType':
      case 'TSCallSignatureDeclaration':
      case 'TSConstructSignatureDeclaration':
      case 'TSMethodSignature':
      case 'TSIndexSignature':
        if (node.type === 'TSMethodSignature' && node.computed) inner(node.key)
        if ('typeParameters' in node && node.typeParameters !== null) inner(node.typeParameters)
        for (const parameter of node.type === 'TSIndexSignature' ? node.parameters : node.params) {
          annotations(parameter)
        }
        if ('returnType' in node && node.returnType !== null) inner(node.returnType)
        if (node.type === 'TSIndexSignature') inner(node.typeAnnotation)
        return
      case 'TSTypePredicate':
        if (node.typeAnnotation !== null) inner(node.typeAnnotation)
        return
      case 'TSNamedTupleMember':
        inner(node.elementType)
        return
      // A mapped type's key is in scope in its `as` clause and its value, not in its constraint.
      case 'TSMappedType': {
        const keyed = new Set([...shadowed, node.key.name])
        inner(node.constraint)
        if (node.nameType !== null) visit(node.nameType, keyed)
        if (node.typeAnnotation !== null) visit(node.typeAnnotation, keyed)
        return
      }
      // An `infer` name is in scope in the true branch only.
      case 'TSConditionalType':
        inner(node.checkType)
        inner(node.extendsType)
        visit(node.trueType, new Set([...shadowed, ...inferredIn(node.extendsType)]))
        inner(node.falseType)
        return
    }
    for (const child of childNodesOf(node)) inner(child)
  }

  visit(root, new Set())
}
