/// <reference types="node" />

import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { existsSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { meta } from './no-cross-package-relative-path.config.js'

export type MessageIds = 'crossPackageRelativePath'

interface Escape {
  readonly specifier: string
  readonly target: string
}

const normalize = (path: string): string => path.replaceAll('\\', '/')

const isOutsidePackage = (packageRoot: string, target: string): boolean => {
  const rel = normalize(relative(packageRoot, target))
  return isAbsolute(rel) || rel === '..' || rel.startsWith('../')
}

const landingOutsideOf = (input: {
  readonly directory: string
  readonly packageRoot: string
  readonly specifier: string
}): Escape | null => {
  const target = resolve(input.directory, input.specifier)
  return isOutsidePackage(input.packageRoot, target) ? { specifier: input.specifier, target } : null
}

const packageRootCache = new Map<string, string | null>()

const packageRootAbove = (directory: string): string | null => {
  const cached = packageRootCache.get(directory)
  if (cached !== undefined) return cached
  let found: string | null
  if (existsSync(join(directory, 'package.json'))) {
    found = directory
  } else {
    const parent = dirname(directory)
    found = parent === directory ? null : packageRootAbove(parent)
  }
  packageRootCache.set(directory, found)
  return found
}

const ownPackageRootOf = (filename: string): string | null =>
  isAbsolute(filename) ? packageRootAbove(dirname(filename)) : null

interface PathBindings {
  readonly joinNames: Set<string>
  readonly resolveNames: Set<string>
  readonly dirnameNames: Set<string>
  readonly fileURLToPathNames: Set<string>
  readonly pathNamespaces: Set<string>
  readonly urlNamespaces: Set<string>
}

type Node = ESTree.Node

const unwrap = (node: Node): Node => {
  let current = node
  while (
    current.type === 'TSAsExpression' || current.type === 'TSSatisfiesExpression' ||
    current.type === 'TSNonNullExpression' || current.type === 'ParenthesizedExpression' ||
    current.type === 'ChainExpression'
  ) {
    current = current.expression
  }
  return current
}

const memberName = (member: ESTree.MemberExpression): string | undefined => {
  if (member.computed) {
    return member.property.type === 'Literal' && typeof member.property.value === 'string'
      ? member.property.value
      : undefined
  }
  return member.property.type === 'Identifier' ? member.property.name : undefined
}

const isImportMeta = (node: Node, property: string): boolean => {
  const value = unwrap(node)
  return value.type === 'MemberExpression' && !value.computed &&
    value.object.type === 'MetaProperty' && value.object.meta.name === 'import' &&
    value.object.property.name === 'meta' && value.property.type === 'Identifier' &&
    value.property.name === property
}

const stringLiteralOf = (node: Node): string | undefined => {
  const value = unwrap(node)
  if (value.type === 'Literal' && typeof value.value === 'string') return value.value
  if (value.type === 'TemplateLiteral' && value.expressions.length === 0) {
    return value.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join('')
  }
  return undefined
}

const staticPrefixOf = (node: Node): { readonly text: string; readonly complete: boolean } | null => {
  const value = unwrap(node)
  const literal = stringLiteralOf(value)
  if (literal !== undefined) return { text: literal, complete: true }
  if (value.type === 'TemplateLiteral') {
    const first = value.quasis[0]
    const head = first === undefined ? '' : first.value.cooked ?? first.value.raw
    return { text: head, complete: false }
  }
  if (value.type === 'BinaryExpression' && value.operator === '+') {
    const left = staticPrefixOf(value.left)
    if (left === null) return null
    if (!left.complete) return left
    const right = staticPrefixOf(value.right)
    if (right === null) return { text: left.text, complete: false }
    return { text: left.text + right.text, complete: right.complete }
  }
  return null
}

const urlScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

const isFileURLToPath = (node: Node, bindings: PathBindings): boolean => {
  const callee = unwrap(node)
  if (callee.type === 'Identifier') return bindings.fileURLToPathNames.has(callee.name)
  return callee.type === 'MemberExpression' && callee.object.type === 'Identifier' &&
    bindings.urlNamespaces.has(callee.object.name) && memberName(callee) === 'fileURLToPath'
}

const isDirname = (node: Node, bindings: PathBindings): boolean => {
  const callee = unwrap(node)
  if (callee.type === 'Identifier') return bindings.dirnameNames.has(callee.name)
  return callee.type === 'MemberExpression' && callee.object.type === 'Identifier' &&
    bindings.pathNamespaces.has(callee.object.name) && memberName(callee) === 'dirname'
}

const onlyArgumentOf = (node: Node): Node | undefined =>
  node.type === 'CallExpression' && node.arguments.length === 1 ? node.arguments[0] : undefined

const relativeUrlOf = (node: Node): string | undefined => {
  const value = unwrap(node)
  if (value.type !== 'NewExpression') return undefined
  const constructor = unwrap(value.callee)
  if (constructor.type !== 'Identifier' || constructor.name !== 'URL') return undefined
  const [path, base] = value.arguments
  if (path === undefined || base === undefined || !isImportMeta(base, 'url')) return undefined
  const literal = stringLiteralOf(path)
  return literal === undefined || urlScheme.test(literal) ? undefined : literal
}

const wrappedUrlOf = (node: Node, bindings: PathBindings): Node | undefined => {
  if (node.type === 'MemberExpression') return memberName(node) === 'pathname' ? node.object : undefined
  return node.type === 'CallExpression' && isFileURLToPath(node.callee, bindings) ? onlyArgumentOf(node) : undefined
}

interface Anchors {
  readonly here: string
  readonly named: Map<string, string>
}

const anchorDirectoryOf = (node: Node, bindings: PathBindings, anchors: Anchors): string | undefined => {
  const value = unwrap(node)
  if (isImportMeta(value, 'dirname')) return anchors.here
  if (value.type === 'Identifier') return value.name === '__dirname' ? anchors.here : anchors.named.get(value.name)
  const url = wrappedUrlOf(value, bindings)
  const relativeUrl = url === undefined ? undefined : relativeUrlOf(url)
  if (relativeUrl !== undefined) return resolve(anchors.here, relativeUrl)
  if (value.type !== 'CallExpression' || !isDirname(value.callee, bindings)) return undefined
  const file = onlyArgumentOf(value)
  const fileUrl = file === undefined ? undefined : wrappedUrlOf(unwrap(file), bindings)
  return fileUrl !== undefined && isImportMeta(fileUrl, 'url') ? anchors.here : undefined
}

interface AnchoredText {
  readonly directory: string
  readonly text: string
  readonly complete: boolean
}

const anchorHeadedTextOf = (node: Node, bindings: PathBindings, anchors: Anchors): AnchoredText | null => {
  const value = unwrap(node)
  const directory = anchorDirectoryOf(value, bindings, anchors)
  if (directory !== undefined) return { directory, text: '', complete: true }
  if (value.type === 'TemplateLiteral' && value.expressions.length > 0) {
    const head = value.expressions[0]
    const headDirectory = head === undefined ? undefined : anchorDirectoryOf(head, bindings, anchors)
    if (headDirectory === undefined) return null
    const second = value.quasis[1]
    const text = second === undefined ? '' : second.value.cooked ?? second.value.raw
    return { directory: headDirectory, text, complete: value.expressions.length === 1 }
  }
  if (value.type === 'BinaryExpression' && value.operator === '+') {
    const left = anchorHeadedTextOf(value.left, bindings, anchors)
    if (left === null) return null
    if (!left.complete) return left
    const right = staticPrefixOf(value.right)
    if (right === null) return { ...left, complete: false }
    return { directory: left.directory, text: left.text + right.text, complete: right.complete }
  }
  return null
}

const pathCallOf = (call: ESTree.CallExpression, bindings: PathBindings): 'join' | 'resolve' | null => {
  const callee = unwrap(call.callee)
  if (callee.type === 'Identifier') {
    if (bindings.joinNames.has(callee.name)) return 'join'
    if (bindings.resolveNames.has(callee.name)) return 'resolve'
    return null
  }
  if (callee.type !== 'MemberExpression') return null
  if (callee.object.type !== 'Identifier' || !bindings.pathNamespaces.has(callee.object.name)) return null
  const name = memberName(callee)
  return name === 'join' || name === 'resolve' ? name : null
}

const emptyBindings = (): PathBindings => ({
  joinNames: new Set<string>(),
  resolveNames: new Set<string>(),
  dirnameNames: new Set<string>(),
  fileURLToPathNames: new Set<string>(),
  pathNamespaces: new Set<string>(),
  urlNamespaces: new Set<string>(),
})

export const noCrossPackageRelativePath = defineRule({
  meta,
  create(context: Context) {
    const filename = context.filename
    const packageRoot = ownPackageRootOf(filename)
    if (packageRoot === null) return {}
    const bindings = emptyBindings()
    const anchors: Anchors = { here: dirname(filename), named: new Map<string, string>() }
    const consumed = new WeakSet<Node>()

    const reportEscape = (node: Node, directory: string, specifier: string): void => {
      if (isOutsidePackage(packageRoot, directory)) return
      const escape = landingOutsideOf({ directory, packageRoot, specifier })
      if (escape !== null) {
        context.report({
          node,
          messageId: 'crossPackageRelativePath',
          data: { specifier: escape.specifier, target: normalize(escape.target) },
        })
      }
    }

    const checkJoinOrResolve = (node: ESTree.CallExpression): void => {
      const args = node.arguments
      const first = args[0]
      const start = first === undefined ? undefined : anchorDirectoryOf(first, bindings, anchors)
      if (start === undefined || isOutsidePackage(packageRoot, start)) return
      let current = start
      let specifier = ''
      for (const argument of args.slice(1)) {
        const prefix = staticPrefixOf(argument)
        if (prefix === null) return
        consumed.add(unwrap(argument))
        specifier = specifier === '' ? prefix.text : `${specifier}/${prefix.text}`
        current = resolve(current, prefix.text)
        if (isOutsidePackage(packageRoot, current)) {
          context.report({
            node,
            messageId: 'crossPackageRelativePath',
            data: { specifier, target: normalize(current) },
          })
          return
        }
        if (!prefix.complete) return
      }
    }

    const checkAnchorHeaded = (node: Node): void => {
      if (consumed.has(node)) return
      const headed = anchorHeadedTextOf(node, bindings, anchors)
      if (headed === null) return
      const specifier = headed.text.replace(/^\/+/u, '')
      if (specifier === '') return
      reportEscape(node, headed.directory, specifier)
    }

    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        const source = node.source.value
        if (source === 'node:path' || source === 'path') {
          for (const specifier of node.specifiers) {
            if (specifier.type === 'ImportSpecifier') {
              const imported = specifier.imported.type === 'Identifier' ? specifier.imported.name : ''
              if (imported === 'join') bindings.joinNames.add(specifier.local.name)
              else if (imported === 'resolve') bindings.resolveNames.add(specifier.local.name)
              else if (imported === 'dirname') bindings.dirnameNames.add(specifier.local.name)
            } else if (
              specifier.type === 'ImportDefaultSpecifier' || specifier.type === 'ImportNamespaceSpecifier'
            ) {
              bindings.pathNamespaces.add(specifier.local.name)
            }
          }
        }
        if (source === 'node:url' || source === 'url') {
          for (const specifier of node.specifiers) {
            if (specifier.type === 'ImportSpecifier') {
              const imported = specifier.imported.type === 'Identifier' ? specifier.imported.name : ''
              if (imported === 'fileURLToPath') bindings.fileURLToPathNames.add(specifier.local.name)
            } else if (
              specifier.type === 'ImportDefaultSpecifier' || specifier.type === 'ImportNamespaceSpecifier'
            ) {
              bindings.urlNamespaces.add(specifier.local.name)
            }
          }
        }
      },
      VariableDeclarator(node: ESTree.VariableDeclarator) {
        const id = unwrap(node.id)
        if (id.type !== 'Identifier' || node.init === null || node.init === undefined) return
        const directory = anchorDirectoryOf(node.init, bindings, anchors)
        if (directory !== undefined) anchors.named.set(id.name, directory)
      },
      NewExpression(node: ESTree.NewExpression) {
        const callee = unwrap(node.callee)
        if (callee.type !== 'Identifier' || callee.name !== 'URL') return
        const [path, base] = node.arguments
        if (path === undefined || base === undefined || !isImportMeta(base, 'url')) return
        const prefix = staticPrefixOf(path)
        if (prefix === null || prefix.text === '' || urlScheme.test(prefix.text)) return
        consumed.add(unwrap(path))
        reportEscape(node, anchors.here, prefix.text)
      },
      CallExpression(node: ESTree.CallExpression) {
        if (pathCallOf(node, bindings) !== null) checkJoinOrResolve(node)
      },
      TemplateLiteral(node: ESTree.TemplateLiteral) {
        checkAnchorHeaded(node)
      },
      BinaryExpression(node: ESTree.BinaryExpression) {
        if (node.operator === '+') checkAnchorHeaded(node)
      },
    }
  },
})
