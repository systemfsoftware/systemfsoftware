import type { MemberExpression, Node } from 'oxc-parser'
import { staticStringValue } from '../ast.js'
import type { DecisionUseContext } from './decision-context.js'
import { nearestFunctionOf } from './decision-policy.js'
import {
  allowedShapesFix,
  calleeText,
  isDecideFnOrigin,
  isEffectFnOrigin,
  isEffectFromResultOrigin,
  isEffectMemberOrigin,
} from './decision-syntax.js'

export const describeDecisionRefusal = (
  context: DecisionUseContext,
  node: Node,
  name: string,
): { readonly found: string; readonly fix: string } => {
  const top = context.climbParens(node)
  const parent = context.parentOf(top)
  if (parent?.type === 'CallExpression' && parent.callee === top) {
    return {
      found: `decision \`${name}\` is called directly as \`${calleeText(parent.callee)}(command)\``,
      fix: allowedShapesFix(name),
    }
  }
  if (parent?.type === 'CallExpression' && parent.arguments.some((argument) => argument === top)) {
    const index = parent.arguments.findIndex((argument) => argument === top)
    if (isDecideFnOrigin(context.model.originOfExpression(parent.callee))) {
      return {
        found: `decision \`${name}\` is passed to \`${calleeText(parent.callee)}(...)\` as argument ${
          String(index + 1)
        } instead of the first`,
        fix: `write \`yield* Workflow.decide(${name}, command)\` with the decision first`,
      }
    }
    return {
      found: `decision \`${name}\` is passed as an argument to \`${calleeText(parent.callee)}(...)\``,
      fix:
        `pass \`${name}\` only as the first argument of \`Workflow.decide(${name}, command)\` or as \`decide.workflow\` of \`Machine.work\``,
    }
  }
  if (parent?.type === 'NewExpression' && parent.arguments.some((argument) => argument === top)) {
    return {
      found: `decision \`${name}\` is passed as an argument to \`new ${calleeText(parent.callee)}(...)\``,
      fix: allowedShapesFix(name),
    }
  }
  if (parent?.type === 'VariableDeclarator' && parent.init === top) {
    if (parent.id.type === 'Identifier') {
      return {
        found: `decision \`${name}\` is aliased as \`${parent.id.name}\``,
        fix: `do not alias \`${name}\`; ${allowedShapesFix(name)}`,
      }
    }
    return {
      found: `decision \`${name}\` is destructured into a local alias`,
      fix: `do not destructure \`${name}\`; ${allowedShapesFix(name)}`,
    }
  }
  if (parent?.type === 'AssignmentPattern' && parent.right === top) {
    return {
      found: `decision \`${name}\` is used as a default parameter`,
      fix: `do not use \`${name}\` as a default value; ${allowedShapesFix(name)}`,
    }
  }
  if (parent?.type === 'PropertyDefinition' && parent.value === top) {
    return {
      found: `decision \`${name}\` is stored in a class field`,
      fix: `do not store \`${name}\` in a class field; ${allowedShapesFix(name)}`,
    }
  }
  if (parent?.type === 'Property' && parent.value === top) {
    return {
      found: `decision \`${name}\` is stored in an object`,
      fix: `do not put \`${name}\` in an object; ${allowedShapesFix(name)}`,
    }
  }
  if (parent?.type === 'ArrayExpression') {
    return {
      found: `decision \`${name}\` is stored in an array`,
      fix: `do not put \`${name}\` in an array; ${allowedShapesFix(name)}`,
    }
  }
  if (parent?.type === 'ReturnStatement' || (parent?.type === 'ArrowFunctionExpression' && parent.body === top)) {
    return {
      found: `decision \`${name}\` is returned from a function`,
      fix: `do not return a decision value; ${allowedShapesFix(name)}`,
    }
  }
  if (parent?.type === 'ExportDefaultDeclaration') {
    return {
      found: `decision \`${name}\` is exported as the default export`,
      fix: `re-export it under its own name \`${name}\``,
    }
  }
  return {
    found: `decision \`${name}\` is used outside the allowed call shapes`,
    fix: allowedShapesFix(name),
  }
}

export const describeMemberRefusal = (
  context: DecisionUseContext,
  member: MemberExpression,
  name: string,
  memberName: string | null,
): { readonly found: string; readonly fix: string } => {
  const label = memberName === null ? `${name}[...]` : `${name}.${memberName}`
  const top = context.climbParens(member)
  const parent = context.parentOf(top)
  if (memberName === 'decide' && parent?.type === 'CallExpression' && parent.callee === top) {
    const wrapper = context.parentOf(context.climbParens(parent))
    if (
      wrapper?.type === 'CallExpression' &&
      wrapper.arguments.some((argument) => argument === context.climbParens(parent)) &&
      isEffectFromResultOrigin(context.model.originOfExpression(wrapper.callee))
    ) {
      return {
        found: `decision \`${name}\` is called as \`Effect.fromResult(${calleeText(member)}(command))\``,
        fix:
          `replace it with \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\``,
      }
    }
    return {
      found: `decision \`${name}\` is called as \`${calleeText(member)}(command)\``,
      fix: `move \`${
        calleeText(member)
      }(command)\` into a test file named \`*.test.ts\` or \`*.spec.ts\`, or replace it with \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\``,
    }
  }
  if (memberName === 'decide' && parent?.type === 'VariableDeclarator' && parent.init === top) {
    const alias = parent.id.type === 'Identifier' ? parent.id.name : null
    return {
      found: alias === null
        ? `decision \`${label}\` is destructured or aliased`
        : `decision \`${label}\` is aliased as \`${alias}\``,
      fix:
        `call \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\` with no alias`,
    }
  }
  if (memberName === 'decide') {
    return {
      found: `decision \`${label}\` is used as a value`,
      fix:
        `call \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\` with no alias`,
    }
  }
  return {
    found: `decision \`${name}\` is accessed as \`${label}\``,
    fix: allowedShapesFix(name),
  }
}

export const describeBadDecideContext = (context: DecisionUseContext, node: Node): string => {
  const call = context.callCalleeOf(node)
  if (call === undefined) {
    const parent = context.effectiveParent(node)
    if (parent?.type === 'VariableDeclarator' && parent.init === context.climbParens(node)) {
      return parent.id.type === 'Identifier' ? `aliased as \`${parent.id.name}\`` : 'destructured or aliased'
    }
    return 'used as a value'
  }
  if (call.arguments.length !== 2) {
    return `called with ${String(call.arguments.length)} argument(s) instead of \`(decision, command)\``
  }
  if (call.arguments.some((argument) => argument.type === 'SpreadElement')) {
    return 'called with a spread argument'
  }
  const topCall = context.climbParens(call)
  const yieldParent = context.parentOf(topCall)
  if (yieldParent?.type !== 'YieldExpression' || !yieldParent.delegate || yieldParent.argument !== topCall) {
    const fn = nearestFunctionOf(context, call)
    if (fn !== undefined) {
      const fnParent = context.parentOf(fn)
      if (fnParent?.type === 'CallExpression' && fnParent.arguments.some((argument) => argument === fn)) {
        const calleeOrigin = context.model.originOfExpression(fnParent.callee)
        if (isEffectMemberOrigin(calleeOrigin, 'suspend')) return 'called inside `Effect.suspend`'
        if (isEffectMemberOrigin(calleeOrigin, 'gen')) return 'called inside a nested `Effect.gen`'
      }
      if (fn.type === 'FunctionDeclaration' || (fn.type === 'FunctionExpression' && fn.id !== null)) {
        return `called in helper \`${fn.id?.name ?? 'anonymous'}\``
      }
      if (fn.type === 'ArrowFunctionExpression') return 'called inside an arrow function callback or helper'
    }
    return 'called without `yield*` directly in a generator body'
  }
  const fn = nearestFunctionOf(context, yieldParent)
  if (fn === undefined) return 'called outside a function'
  const outer = context.parentOf(fn)
  if (outer?.type === 'CallExpression' && outer.arguments[0] === fn) {
    const callee = outer.callee
    if (callee.type === 'CallExpression') {
      const innerOrigin = context.model.originOfExpression(callee.callee)
      if (isEffectFnOrigin(innerOrigin)) {
        const nameArg = callee.arguments[0]
        const name = nameArg === undefined || nameArg.type === 'SpreadElement' ? null : staticStringValue(nameArg)
        if (name === null || name.trim() === '') return 'called inside an unnamed `Effect.fn`'
      }
      if (isEffectMemberOrigin(innerOrigin, 'gen')) return 'called inside a nested `Effect.gen`'
    } else if (isEffectFnOrigin(context.model.originOfExpression(callee))) {
      return 'called inside an unnamed `Effect.fn`'
    } else if (isEffectMemberOrigin(context.model.originOfExpression(callee), 'gen')) {
      return 'called inside a nested `Effect.gen`'
    }
  }
  if (fn.type === 'ArrowFunctionExpression') return 'called inside an arrow function callback'
  if (fn.type === 'FunctionDeclaration' || (fn.type === 'FunctionExpression' && fn.id !== null)) {
    const name = fn.id?.name
    return name === undefined ? 'called in a helper function' : `called in helper \`${name}\``
  }
  if (fn.type === 'FunctionExpression' && fn.generator) {
    let ancestor = context.parentOf(fn)
    while (ancestor !== undefined) {
      if (ancestor.type === 'CallExpression') {
        const ancestorCalleeOrigin = context.model.originOfExpression(ancestor.callee)
        if (isEffectMemberOrigin(ancestorCalleeOrigin, 'suspend')) return 'called inside `Effect.suspend`'
        if (isEffectMemberOrigin(ancestorCalleeOrigin, 'gen')) return 'called inside a nested `Effect.gen`'
        break
      }
      ancestor = context.parentOf(ancestor)
    }
  }
  return "called outside the generator body of a named `Effect.fn('<name>')`"
}
