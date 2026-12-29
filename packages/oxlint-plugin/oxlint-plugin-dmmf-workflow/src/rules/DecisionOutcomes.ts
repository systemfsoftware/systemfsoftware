import type { Context, ESTree } from '@oxlint/plugins'
import type { MakeBoundary } from '@systemfsoftware/oxlint-make-boundary'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseSync } from 'oxc-parser'
import { namedPropertyValue, objectExpressionOf, unwrapExpression } from './MachineStateOptions.js'

export type DecisionRefusalId = 'singleOutcome' | 'twoEmptyOutcomes' | 'oneEmptyOutcome'
export type DecisionRefusal = { readonly id: DecisionRefusalId; readonly outcomes: string }

type Node = ESTree.Node
type ImportRef = { source: string; name: string }
type ExportRef = { source?: string; name: string }
type Mod = { file: string; values: Map<string, Node>; imports: Map<string, ImportRef>; exports: Map<string, ExportRef> }
type Ref = { mod: Mod; node: Node }
type Variant = { name: string; empty: boolean }
type Answer = { variants: Variant[]; list: boolean }

const MAX_HOPS = 32
const ARRAY_KINDS: ReadonlySet<string> = new Set(['Array', 'NonEmptyArray'])

const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && 'type' in v
const str = (v: unknown): string | undefined => typeof v === 'string' ? v : undefined
const nameOf = (n: Node): string | undefined =>
  n.type === 'Identifier' ? n.name : n.type === 'Literal' ? str(n.value) : undefined
const argNode = (n: Node | undefined): Node | undefined => n !== undefined && n.type !== 'SpreadElement' ? n : undefined

const modOf = (file: string, body: readonly unknown[]): Mod => {
  const m: Mod = { file, values: new Map(), imports: new Map(), exports: new Map() }
  const putValue = (name: string, node: Node, exported: boolean) => {
    m.values.set(name, node)
    if (exported) m.exports.set(name, { name })
  }
  for (const raw of body.filter(isNode)) {
    const s = raw.type === 'ExportNamedDeclaration' && raw.declaration !== null ? raw.declaration : raw
    const exported = raw.type === 'ExportNamedDeclaration'
    if (s.type === 'ImportDeclaration' && s.importKind !== 'type') {
      for (const sp of s.specifiers) {
        const name = sp.type === 'ImportNamespaceSpecifier'
          ? '*'
          : sp.type === 'ImportDefaultSpecifier'
          ? 'default'
          : nameOf(sp.imported)
        if (name !== undefined) m.imports.set(sp.local.name, { source: s.source.value, name })
      }
    }
    if (raw.type === 'ExportDefaultDeclaration' && isNode(raw.declaration)) putValue('default', raw.declaration, true)
    if (s.type === 'ClassDeclaration' && s.id !== null) putValue(s.id.name, s, exported)
    if (s.type === 'VariableDeclaration' && s.kind === 'const') {
      for (const d of s.declarations) {
        if (d.id.type === 'Identifier' && d.init !== null) putValue(d.id.name, d.init, exported)
      }
    }
    if (raw.type === 'ExportNamedDeclaration') {
      for (const sp of raw.specifiers) {
        const ex = nameOf(sp.exported), loc = nameOf(sp.local)
        if (ex !== undefined && loc !== undefined) {
          m.exports.set(ex, raw.source !== null ? { source: raw.source.value, name: loc } : { name: loc })
        }
      }
    }
  }
  return m
}

const loadMod = (cache: Map<string, Mod>, file: string): Mod | undefined => {
  if (cache.has(file)) return cache.get(file)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
  const parsed = parseSync(file, text)
  const m = parsed.errors.length === 0 ? modOf(file, parsed.program.body) : undefined
  if (m !== undefined) cache.set(file, m)
  return m
}

const importFile = (fromFile: string, source: string): string | undefined => {
  if (!source.startsWith('.')) return undefined
  const b = resolve(dirname(fromFile), source)
  const candidates = [
    b.replace(/\.js$/, '.ts'),
    b.replace(/\.mjs$/, '.mts'),
    `${b}.ts`,
    `${b}.tsx`,
    b,
    join(b, 'index.ts'),
  ]
  return candidates.find((p) => existsSync(p))
}

const importedRef = (
  cache: Map<string, Mod>,
  from: Mod,
  source: string,
  name: string,
  depth: number,
): Ref | undefined => {
  const file = importFile(from.file, source)
  const target = file === undefined ? undefined : loadMod(cache, file)
  const ex = target?.exports.get(name)
  if (target === undefined || ex === undefined) return undefined
  if (ex.source !== undefined) return importedRef(cache, target, ex.source, ex.name, depth + 1)
  const value = target.values.get(ex.name)
  return value === undefined ? undefined : resolveRef(cache, target, value, depth + 1)
}

function resolveRef(cache: Map<string, Mod>, mod: Mod, raw: Node, depth: number): Ref | undefined {
  if (depth >= MAX_HOPS) return undefined
  const node = unwrapExpression(raw)
  if (node.type === 'Identifier') {
    const local = mod.values.get(node.name)
    if (local !== undefined) return resolveRef(cache, mod, local, depth + 1)
    const imp = mod.imports.get(node.name)
    if (imp !== undefined && imp.name !== '*' && imp.source.startsWith('.')) {
      return importedRef(cache, mod, imp.source, imp.name, depth + 1)
    }
  }
  if (node.type === 'MemberExpression' && node.object.type === 'Identifier') {
    const imp = mod.imports.get(node.object.name), prop = nameOf(node.property)
    if (imp !== undefined && imp.name === '*' && imp.source.startsWith('.') && prop !== undefined) {
      const via = importedRef(cache, mod, imp.source, prop, depth + 1)
      if (via !== undefined) return via
    }
  }
  return { mod, node }
}

const isSchemaNs = (mod: Mod, node: Node): boolean => {
  const n = unwrapExpression(node)
  const imp = n.type === 'Identifier' ? mod.imports.get(n.name) : undefined
  return imp !== undefined && (
    (imp.source === 'effect/Schema' && (imp.name === '*' || imp.name === 'Schema')) ||
    (imp.source === 'effect' && imp.name === 'Schema')
  )
}

const schemaMember = (mod: Mod, raw: Node): string | undefined => {
  let n = unwrapExpression(raw)
  while (n.type === 'CallExpression') n = unwrapExpression(n.callee)
  if (n.type === 'MemberExpression') {
    const prop = nameOf(n.property)
    return prop !== undefined && isSchemaNs(mod, n.object) ? prop : undefined
  }
  const imp = n.type === 'Identifier' ? mod.imports.get(n.name) : undefined
  return imp !== undefined && imp.source === 'effect/Schema' && imp.name !== '*' ? imp.name : undefined
}

const fieldsEmpty = (node: Node | undefined): boolean | undefined => {
  if (node === undefined || node.type !== 'ObjectExpression') return undefined
  if (node.properties.some((p) => p.type !== 'Property')) return undefined
  return node.properties.length === 0
}

const variantOf = (mod: Mod, node: Node): Variant | undefined => {
  const call = node.type === 'ClassDeclaration' ? node.superClass : node
  if (call === null || call.type !== 'CallExpression') return undefined
  const kind = schemaMember(mod, call)
  if (kind !== 'TaggedStruct' && kind !== 'TaggedClass') return undefined
  const first = argNode(call.arguments[0])
  const name = first?.type === 'Literal' ? str(first.value) : undefined
  const empty = fieldsEmpty(argNode(call.arguments[1]))
  return name !== undefined && empty !== undefined ? { name, empty } : undefined
}

const membersOf = (call: ESTree.CallExpression): readonly Node[] | undefined => {
  const first = call.arguments[0]
  const raw: readonly unknown[] = first?.type === 'ArrayExpression' ? first.elements : call.arguments
  const nodes = raw.filter(isNode)
  return nodes.length === raw.length && !nodes.some((n) => n.type === 'SpreadElement') ? nodes : undefined
}

const outcomesOf = (cache: Map<string, Mod>, mod: Mod, node: Node, depth: number): Answer | undefined => {
  const r = resolveRef(cache, mod, node, depth)
  if (r === undefined) return undefined
  const v = variantOf(r.mod, r.node)
  if (v !== undefined) return { variants: [v], list: false }
  if (r.node.type !== 'CallExpression') return undefined
  const kind = schemaMember(r.mod, r.node)
  if (kind === 'Union') {
    const parts = membersOf(r.node)?.map((m) => outcomesOf(cache, r.mod, m, depth + 1))
    if (parts === undefined || parts.some((p) => p === undefined || p.list)) return undefined
    return { variants: parts.flatMap((p) => p?.variants ?? []), list: false }
  }
  const elem = kind !== undefined && ARRAY_KINDS.has(kind) ? argNode(r.node.arguments[0]) : undefined
  const inner = elem === undefined ? undefined : outcomesOf(cache, r.mod, elem, depth + 1)
  return inner === undefined ? undefined : { variants: inner.variants, list: true }
}

const isNever = (cache: Map<string, Mod>, mod: Mod, node: Node): boolean => {
  const r = resolveRef(cache, mod, node, 0)
  if (r === undefined) return false
  if (r.node.type === 'MemberExpression') return nameOf(r.node.property) === 'Never' && isSchemaNs(r.mod, r.node.object)
  const imp = r.node.type === 'Identifier' ? r.mod.imports.get(r.node.name) : undefined
  return imp !== undefined && imp.source === 'effect/Schema' && imp.name === 'Never'
}

/** Unresolved schemas and non-Never error channels stay silent; only a provable shape is refused. */
const classify = (cache: Map<string, Mod>, root: Mod, decision: Node, error: Node): DecisionRefusal | undefined => {
  if (!isNever(cache, root, error)) return undefined
  const answer = outcomesOf(cache, root, decision, 0)
  if (answer === undefined) return undefined
  const n = answer.variants.length, empty = answer.variants.filter((v) => v.empty).length
  const outcomes = answer.variants.map((v) => v.name).join(', ')
  if (n === 1) return { id: 'singleOutcome', outcomes }
  if (!answer.list && n === 2 && empty === 2) return { id: 'twoEmptyOutcomes', outcomes }
  if (!answer.list && n === 2 && empty === 1) return { id: 'oneEmptyOutcome', outcomes }
  return undefined
}

export const makeDecisionChecker = (context: Context): (b: MakeBoundary) => DecisionRefusal | undefined => {
  const file = resolve(context.filename)
  const root = modOf(file, context.sourceCode.ast.body)
  const cache = new Map<string, Mod>([[file, root]])
  return (b) => {
    const first = argNode(b.makeCall.arguments[0])
    if (first === undefined) return undefined
    const options = objectExpressionOf(first, context, new Set())
    if (options === null) return undefined
    const decision = namedPropertyValue(options, 'decision', context)
    const error = namedPropertyValue(options, 'error', context)
    return decision === null || error === null ? undefined : classify(cache, root, decision, error)
  }
}
