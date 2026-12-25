import type { ArrowFunctionExpression, Class, Function, Node, Program, Statement } from 'oxc-parser'
import { childNodesOf } from './ast.js'
import { declaredNamesOf } from './declared-names.js'
import { collectNames } from './patterns.js'
import { type Binding, declareName, nearestFunctionScope, resolveBinding, type Scope } from './scope.js'

export interface ScopeInfo {
  readonly references: WeakMap<Node, Binding | null>
}

const declarationStatementsOf = (statements: readonly Statement[]): readonly Node[] => {
  const declarations: Node[] = []
  for (const statement of statements) {
    if (statement.type === 'ExportNamedDeclaration') {
      if (statement.declaration !== null) declarations.push(statement.declaration)
      continue
    }
    if (statement.type === 'ExportDefaultDeclaration') {
      declarations.push(statement.declaration)
      continue
    }
    declarations.push(statement)
  }
  return declarations
}

export const buildScopes = (program: Program, importIndexByName: ReadonlyMap<string, number>): ScopeInfo => {
  const references: WeakMap<Node, Binding | null> = new WeakMap()
  const programScope: Scope = { parent: null, bindings: new Map(), functionScope: true }

  const predeclare = (statements: readonly Statement[], scope: Scope, top: boolean): void => {
    for (const statement of statements) {
      if (statement.type === 'ImportDeclaration') {
        if (!top) continue
        for (const specifier of statement.specifiers) {
          const importIndex = importIndexByName.get(specifier.local.name)
          if (importIndex === undefined) continue
          declareName(scope, specifier.local.name, {
            kind: 'import',
            name: specifier.local.name,
            importIndex,
          })
        }
        continue
      }
    }
    for (const declaration of declarationStatementsOf(statements)) {
      const isVar = declaration.type === 'VariableDeclaration' && declaration.kind === 'var'
      const target = isVar ? nearestFunctionScope(scope) : scope
      const isTop = target === programScope && (isVar || top)
      for (const [name, declaredBy] of declaredNamesOf(declaration)) {
        declareName(target, name, isTop ? { kind: 'top', name } : { kind: 'inner', name, declaredBy })
      }
    }
  }

  const bindPattern = (pattern: Node, scope: Scope): void => {
    const names: string[] = []
    collectNames(pattern, names)
    for (const name of names) declareName(scope, name, { kind: 'inner', name, declaredBy: null })
  }

  const bindTypeParameters = (declaration: Node, scope: Scope): void => {
    if (declaration.type !== 'TSTypeParameterDeclaration') return
    for (const parameter of declaration.params) {
      declareName(scope, parameter.name.name, { kind: 'inner', name: parameter.name.name, declaredBy: null })
    }
  }

  const isFunctionNode = (node: Node): node is Function | ArrowFunctionExpression =>
    node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression' || node.type === 'TSDeclareFunction' ||
    node.type === 'TSEmptyBodyFunctionExpression'

  const visitDecorators = (node: Node, scope: Scope): void => {
    if (!('decorators' in node)) return
    for (const decorator of node.decorators ?? []) visitNode(decorator.expression, scope)
  }

  const visitFunction = (fn: Function | ArrowFunctionExpression, outer: Scope): void => {
    // A parameter's decorator runs outside the function: it does not see the parameters.
    for (const parameter of fn.params) visitDecorators(parameter, outer)
    const scope: Scope = { parent: outer, bindings: new Map(), functionScope: true }
    if (fn.type !== 'ArrowFunctionExpression' && fn.id !== null) {
      declareName(scope, fn.id.name, { kind: 'inner', name: fn.id.name, declaredBy: fn })
    }
    if (fn.typeParameters !== undefined && fn.typeParameters !== null) bindTypeParameters(fn.typeParameters, scope)
    for (const parameter of fn.params) bindPattern(parameter, scope)
    for (const parameter of fn.params) visitPatternDefaults(parameter, scope)
    if (fn.type === 'ArrowFunctionExpression' && fn.body.type !== 'BlockStatement') {
      visitNode(fn.body, scope)
      return
    }
    if (fn.body !== null && fn.body.type === 'BlockStatement') {
      predeclare(fn.body.body, scope, false)
      for (const statement of fn.body.body) visitNode(statement, scope)
    }
  }

  const visitPatternDefaults = (pattern: Node, scope: Scope): void => {
    if (pattern.type === 'AssignmentPattern') {
      visitNode(pattern.right, scope)
      visitPatternDefaults(pattern.left, scope)
      return
    }
    if (pattern.type === 'ObjectPattern') {
      for (const property of pattern.properties) {
        if (property.type === 'Property') {
          if (property.computed) visitNode(property.key, scope)
          visitPatternDefaults(property.value, scope)
        } else {
          visitPatternDefaults(property.argument, scope)
        }
      }
      return
    }
    if (pattern.type === 'ArrayPattern') {
      for (const element of pattern.elements) if (element !== null) visitPatternDefaults(element, scope)
      return
    }
    if (pattern.type === 'RestElement') {
      visitPatternDefaults(pattern.argument, scope)
      return
    }
    if (pattern.type === 'TSParameterProperty') visitPatternDefaults(pattern.parameter, scope)
  }

  const visitClass = (cls: Class, outer: Scope): void => {
    visitDecorators(cls, outer)
    if (cls.superClass !== null) visitNode(cls.superClass, outer)
    const scope: Scope = { parent: outer, bindings: new Map(), functionScope: false }
    if (cls.type === 'ClassExpression' && cls.id !== null) {
      declareName(scope, cls.id.name, { kind: 'inner', name: cls.id.name, declaredBy: cls })
    }
    if (cls.typeParameters !== undefined && cls.typeParameters !== null) bindTypeParameters(cls.typeParameters, scope)
    for (const element of cls.body.body) {
      // TypeScript resolves a member decorator in its class.
      visitDecorators(element, scope)
      if (element.type === 'PropertyDefinition' || element.type === 'AccessorProperty') {
        if (element.computed) visitNode(element.key, scope)
        if (element.value !== null) visitNode(element.value, scope)
        continue
      }
      if (element.type === 'MethodDefinition' || element.type === 'TSAbstractMethodDefinition') {
        if (element.computed) visitNode(element.key, scope)
        visitFunction(element.value, scope)
        continue
      }
      if (element.type === 'StaticBlock') {
        const blockScope: Scope = { parent: scope, bindings: new Map(), functionScope: false }
        predeclare(element.body, blockScope, false)
        for (const statement of element.body) visitNode(statement, blockScope)
      }
    }
  }

  const visitBlock = (statements: readonly Statement[], outer: Scope): void => {
    const scope: Scope = { parent: outer, bindings: new Map(), functionScope: false }
    predeclare(statements, scope, false)
    for (const statement of statements) visitNode(statement, scope)
  }

  const visitNode = (node: Node, scope: Scope): void => {
    if (node.type === 'Identifier') {
      references.set(node, resolveBinding(scope, node.name))
      return
    }
    if (isFunctionNode(node)) {
      visitFunction(node, scope)
      return
    }
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      visitClass(node, scope)
      return
    }
    if (node.type === 'BlockStatement') {
      visitBlock(node.body, scope)
      return
    }
    if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration') return
    if (node.type === 'ExportNamedDeclaration') {
      if (node.declaration !== null) visitNode(node.declaration, scope)
      return
    }
    if (node.type === 'ExportDefaultDeclaration') {
      visitNode(node.declaration, scope)
      return
    }
    if (node.type === 'VariableDeclaration') {
      for (const declarator of node.declarations) {
        if (declarator.init !== null) visitNode(declarator.init, scope)
      }
      return
    }
    if (node.type === 'MemberExpression') {
      visitNode(node.object, scope)
      if (node.computed) visitNode(node.property, scope)
      return
    }
    if (node.type === 'Property') {
      if (node.computed) visitNode(node.key, scope)
      visitNode(node.value, scope)
      return
    }
    if (node.type === 'TSQualifiedName') {
      visitNode(node.left, scope)
      return
    }
    if (node.type === 'ForStatement') {
      const loopScope: Scope = { parent: scope, bindings: new Map(), functionScope: false }
      if (node.init !== null) {
        if (node.init.type === 'VariableDeclaration') predeclare([node.init], loopScope, false)
        visitNode(node.init, loopScope)
      }
      if (node.test !== null) visitNode(node.test, loopScope)
      if (node.update !== null) visitNode(node.update, loopScope)
      visitNode(node.body, loopScope)
      return
    }
    if (node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      const loopScope: Scope = { parent: scope, bindings: new Map(), functionScope: false }
      if (node.left.type === 'VariableDeclaration') {
        predeclare([node.left], loopScope, false)
        visitNode(node.left, loopScope)
      } else {
        visitNode(node.left, loopScope)
      }
      visitNode(node.right, scope)
      visitNode(node.body, loopScope)
      return
    }
    if (node.type === 'CatchClause') {
      const catchScope: Scope = { parent: scope, bindings: new Map(), functionScope: false }
      if (node.param !== null) bindPattern(node.param, catchScope)
      predeclare(node.body.body, catchScope, false)
      for (const statement of node.body.body) visitNode(statement, catchScope)
      return
    }
    if (node.type === 'SwitchStatement') {
      visitNode(node.discriminant, scope)
      const switchScope: Scope = { parent: scope, bindings: new Map(), functionScope: false }
      for (const item of node.cases) {
        for (const statement of item.consequent) predeclare([statement], switchScope, false)
      }
      for (const item of node.cases) {
        if (item.test !== null) visitNode(item.test, switchScope)
        for (const statement of item.consequent) visitNode(statement, switchScope)
      }
      return
    }
    if (node.type === 'LabeledStatement') {
      visitNode(node.body, scope)
      return
    }
    if (node.type === 'BreakStatement' || node.type === 'ContinueStatement') return
    if (node.type === 'TSTypeParameterDeclaration') return
    if (node.type === 'TSPropertySignature') {
      if (node.computed) visitNode(node.key, scope)
      if (node.typeAnnotation !== null) visitNode(node.typeAnnotation, scope)
      return
    }
    if (node.type === 'TSMethodSignature') {
      if (node.computed) visitNode(node.key, scope)
      for (const parameter of node.params) visitPatternDefaults(parameter, scope)
      if (node.returnType !== null) visitNode(node.returnType, scope)
      return
    }
    if (node.type === 'TSEnumMember') {
      if (node.initializer !== null) visitNode(node.initializer, scope)
      return
    }
    if (node.type === 'TSTypeParameter') {
      if (node.constraint !== null) visitNode(node.constraint, scope)
      if (node.default !== null) visitNode(node.default, scope)
      return
    }
    if (node.type === 'TSInterfaceDeclaration') {
      const interfaceScope: Scope = { parent: scope, bindings: new Map(), functionScope: false }
      if (node.typeParameters !== null) bindTypeParameters(node.typeParameters, interfaceScope)
      for (const heritage of node.extends) visitNode(heritage, interfaceScope)
      visitNode(node.body, interfaceScope)
      return
    }
    if (node.type === 'TSTypeAliasDeclaration') {
      const aliasScope: Scope = { parent: scope, bindings: new Map(), functionScope: false }
      if (node.typeParameters !== null) bindTypeParameters(node.typeParameters, aliasScope)
      visitNode(node.typeAnnotation, aliasScope)
      return
    }
    for (const child of childNodesOf(node)) visitNode(child, scope)
  }

  predeclare(program.body, programScope, true)
  for (const statement of program.body) visitNode(statement, programScope)
  return { references }
}
