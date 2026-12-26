import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { collectMakeBoundaries, isNode, type MakeBodyKind, walkNodes } from '@systemfsoftware/oxlint-make-boundary'
import { isTestFile } from './workflow-match-exhaustive.config.js'
import {
  meta,
  UNCONSTRUCTED_ACTUAL,
  UNCONSTRUCTED_EXPECTED,
  UNCONSTRUCTED_FIX,
} from './workflow-variant-constructed.config.js'

export type MessageIds = 'unconstructedVariant'

const RESULT_TYPE_NAME = 'Result'
const SCHEMA_MAKE_MEMBER = 'make'
const SCHEMA_UNION_MEMBER = 'Union'
const DATA_ENUM_NAME = 'TaggedEnum'
const TAG_PROPERTY = '_tag'
const MAX_ALIAS_HOPS = 8

type Channel = 'decision' | 'error'

interface DeclaredVariant {
  readonly channel: Channel
  readonly name: string
  readonly node: ESTree.Node
}

interface FileFacts {
  readonly aliases: ReadonlyMap<string, ESTree.Node>
  readonly interfaces: ReadonlyMap<string, readonly ESTree.TSSignature[]>
  readonly unionMembers: ReadonlyMap<string, readonly ESTree.Node[]>
  /** Variant classes this file declares — the only names a channel annotation can declare. */
  readonly declaredClassNames: ReadonlySet<string>
  /** Variant values this file constructs — the report path's construction evidence. */
  readonly constructedNames: ReadonlySet<string>
}

const isIdentifierNode = (node: ESTree.Node): node is ESTree.IdentifierReference => node.type === 'Identifier'

const writtenTypeName = (typeName: ESTree.TSTypeName): string | null => {
  if (typeName.type === 'Identifier') return typeName.name
  if (typeName.type === 'TSQualifiedName') return typeName.right.name
  return null
}

const unwrapParenthesized = (node: ESTree.Node): ESTree.Node =>
  node.type === 'TSParenthesizedType' ? unwrapParenthesized(node.typeAnnotation) : node

/** A member written as a type reference or as the value identifier a `S.Union([…])` names. */
const referencedName = (node: ESTree.Node): string | null => {
  const unwrapped = unwrapParenthesized(node)
  if (unwrapped.type === 'TSTypeReference') return writtenTypeName(unwrapped.typeName)
  return isIdentifierNode(unwrapped) ? unwrapped.name : null
}

const receiverOfSchemaMemberCall = (callee: ESTree.Expression, member: string): string | null => {
  if (callee.type !== 'MemberExpression' || callee.computed) return null
  if (callee.property.type !== 'Identifier' || callee.property.name !== member) return null
  return isIdentifierNode(callee.object) ? callee.object.name : null
}

const unionMembersOf = (node: ESTree.Expression): readonly ESTree.Node[] | null => {
  if (node.type !== 'CallExpression') return null
  if (receiverOfSchemaMemberCall(node.callee, SCHEMA_UNION_MEMBER) === null) return null
  const args = node.arguments
  const first = args[0]
  const candidates: readonly unknown[] = args.length === 1 && first !== undefined && first.type === 'ArrayExpression'
    ? first.elements
    : args
  const members: ESTree.Node[] = []
  for (const candidate of candidates) {
    if (!isNode(candidate)) return null
    if (isIdentifierNode(candidate)) {
      members.push(candidate)
      continue
    }
    if (candidate.type !== 'CallExpression') return null
    const nested = unionMembersOf(candidate)
    if (nested === null) return null
    members.push(...nested)
  }
  return members.length === 0 ? null : members
}

const keyName = (key: ESTree.PropertyKey): string | null => {
  if (key.type === 'Identifier') return key.name
  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : null
}

const literalTagOf = (members: readonly ESTree.TSSignature[]): string | null => {
  for (const member of members) {
    if (member.type !== 'TSPropertySignature' || keyName(member.key) !== TAG_PROPERTY) continue
    const type = member.typeAnnotation?.typeAnnotation
    if (type?.type !== 'TSLiteralType' || type.literal.type !== 'Literal') return null
    return typeof type.literal.value === 'string' ? type.literal.value : null
  }
  return null
}

/** The variants of a written `Data.TaggedEnum<{ … }>`, or `null` when the node is not one. */
const enumKeysOf = (node: ESTree.Node): readonly ESTree.TSPropertySignature[] | null => {
  if (node.type !== 'TSTypeReference' || writtenTypeName(node.typeName) !== DATA_ENUM_NAME) return null
  const variants = node.typeArguments?.params[0]
  if (variants?.type !== 'TSTypeLiteral') return null
  return variants.members.filter((member) => member.type === 'TSPropertySignature')
}

/** Every string an expression may take: a literal, or either side of a condition. */
const stringsOf = (node: ESTree.Node): readonly string[] => {
  if (node.type === 'Literal') return typeof node.value === 'string' ? [node.value] : []
  if (node.type === 'ConditionalExpression') return [...stringsOf(node.consequent), ...stringsOf(node.alternate)]
  return node.type === 'TSAsExpression' ? stringsOf(node.expression) : []
}

const calledNameOf = (callee: ESTree.Expression): string | null => {
  if (isIdentifierNode(callee)) return callee.name
  if (callee.type !== 'MemberExpression' || callee.computed) return null
  return callee.property.type === 'Identifier' ? callee.property.name : null
}

const collectFileFacts = (context: Context): FileFacts => {
  const aliases = new Map<string, ESTree.Node>()
  const interfaces = new Map<string, readonly ESTree.TSSignature[]>()
  const unionMembers = new Map<string, readonly ESTree.Node[]>()
  const declaredClassNames = new Set<string>()
  const constructedNames = new Set<string>()

  walkNodes(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    switch (node.type) {
      case 'TSTypeAliasDeclaration':
        aliases.set(node.id.name, node.typeAnnotation)
        return
      case 'TSInterfaceDeclaration':
        interfaces.set(node.id.name, node.body.body)
        return
      case 'ClassDeclaration':
      case 'ClassExpression':
        if (node.id !== null) declaredClassNames.add(node.id.name)
        return
      case 'VariableDeclarator': {
        const init = node.init
        if (init === null || !isIdentifierNode(node.id)) return
        // Only the union const is a declaration: `const X = S.Union([…])` names X's
        // members as the declared variants. A local bound to a constructed value
        // (`const accepted = new Admitted({})`) declares no variant class, so it is
        // recorded nowhere: an annotation that names such a local declares nothing, and
        // the report speaks only for the classes this file declares.
        const members = unionMembersOf(init)
        if (members !== null) unionMembers.set(node.id.name, members)
        return
      }
      case 'NewExpression':
        if (isIdentifierNode(node.callee)) constructedNames.add(node.callee.name)
        return
      case 'CallExpression': {
        const name = receiverOfSchemaMemberCall(node.callee, SCHEMA_MAKE_MEMBER)
        if (name !== null) constructedNames.add(name)
        const called = calledNameOf(node.callee)
        if (called !== null) constructedNames.add(called)
        // `Result.map(checked, Accepted)` hands the constructor over instead of calling it.
        for (const argument of node.arguments) {
          const handed = argument.type === 'SpreadElement' ? null : calledNameOf(argument)
          if (handed !== null) constructedNames.add(handed)
        }
        return
      }
      case 'Property':
        if (keyName(node.key) === TAG_PROPERTY) { for (const tag of stringsOf(node.value)) constructedNames.add(tag) }
        return
      default:
        return
    }
  })

  return { aliases, interfaces, unionMembers, declaredClassNames, constructedNames }
}

const resolveResultReference = (node: ESTree.Node, facts: FileFacts, hops: number): ESTree.Node => {
  const unwrapped = unwrapParenthesized(node)
  if (hops >= MAX_ALIAS_HOPS) return unwrapped
  if (unwrapped.type !== 'TSTypeReference') return unwrapped
  const name = writtenTypeName(unwrapped.typeName)
  if (name === null || name === RESULT_TYPE_NAME) return unwrapped
  const aliased = facts.aliases.get(name)
  return aliased === undefined ? unwrapped : resolveResultReference(aliased, facts, hops + 1)
}

const declaredVariantsOf = (
  node: ESTree.Node,
  channel: Channel,
  facts: FileFacts,
  hops: number,
): readonly DeclaredVariant[] => {
  const unwrapped = unwrapParenthesized(node)
  if (unwrapped.type === 'TSUnionType') {
    return unwrapped.types.flatMap((member) => declaredVariantsOf(member, channel, facts, hops))
  }
  const enumKeys = enumKeysOf(unwrapped)
  if (enumKeys !== null) {
    return enumKeys.flatMap((member) => {
      const tag = keyName(member.key)
      return tag === null ? [] : [{ channel, name: tag, node: member }]
    })
  }
  if (unwrapped.type === 'TSTypeLiteral') {
    const tag = literalTagOf(unwrapped.members)
    return tag === null ? [] : [{ channel, name: tag, node: unwrapped }]
  }
  const name = referencedName(unwrapped)
  if (name === null) return []
  const interfaceMembers = facts.interfaces.get(name)
  if (interfaceMembers !== undefined) {
    const tag = literalTagOf(interfaceMembers)
    return tag === null ? [] : [{ channel, name: tag, node: unwrapped }]
  }
  if (facts.declaredClassNames.has(name)) return [{ channel, name, node: unwrapped }]
  if (hops >= MAX_ALIAS_HOPS) return []
  const members = facts.unionMembers.get(name)
  if (members !== undefined) {
    return members.flatMap((member) => declaredVariantsOf(member, channel, facts, hops + 1))
  }
  const aliased = facts.aliases.get(name)
  return aliased === undefined ? [] : declaredVariantsOf(aliased, channel, facts, hops + 1)
}

const channelsOf = (
  decision: ESTree.Node | undefined,
  error: ESTree.Node | undefined,
  facts: FileFacts,
): readonly DeclaredVariant[] => [
  ...(decision === undefined ? [] : declaredVariantsOf(decision, 'decision', facts, 0)),
  ...(error === undefined ? [] : declaredVariantsOf(error, 'error', facts, 0)),
]

const declaredChannelsOf = (
  makeCall: ESTree.CallExpression,
  body: MakeBodyKind,
  facts: FileFacts,
): readonly DeclaredVariant[] => {
  const stated = makeCall.typeArguments?.params
  if (stated !== undefined) return channelsOf(stated[1], stated[2], facts)

  const annotation = body.returnType
  if (annotation === null || annotation === undefined) return []

  const reference = resolveResultReference(annotation.typeAnnotation, facts, 0)
  if (reference.type !== 'TSTypeReference') return []
  if (writtenTypeName(reference.typeName) !== RESULT_TYPE_NAME) return []

  const args = reference.typeArguments === null ? [] : reference.typeArguments.params
  return channelsOf(args[0], args[1], facts)
}

/**
 * The variant-reachability rule. A workflow construction declares its decision and error
 * channels in the type arguments of `Workflow.make`, or in the decider's `Result.Result`
 * return annotation, inline or through in-file aliases. Every variant this file declares
 * for a channel, as a class, a `Data.TaggedEnum` key or an object type with a literal
 * `_tag`, must be built in this file. Building is read from constructor calls and from
 * objects carrying the `_tag`, never from the declaration, so a variant named only in a
 * comment or an unrelated string is still unreachable. A local bound to a constructed
 * value declares no variant, so an annotation that names one stays silent.
 *
 * A decision whose body cannot be located from this file (an imported `decide`)
 * opens nothing to judge here, and a variant whose class is imported is a name this
 * file's AST cannot resolve — both stay silent. `*.tst.ts` type probes run nowhere
 * and are exempt.
 */
export const workflowVariantConstructed = defineRule({
  meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    return {
      Program() {
        const boundaries = collectMakeBoundaries(context)
        if (boundaries.length === 0) return

        const facts = collectFileFacts(context)
        const reported = new Set<string>()

        for (const boundary of boundaries) {
          const body = boundary.resolvedBody
          if (body === null) continue

          for (const variant of declaredChannelsOf(boundary.makeCall, body, facts)) {
            if (facts.constructedNames.has(variant.name)) continue
            const key = `${variant.channel}:${variant.name}`
            if (reported.has(key)) continue
            reported.add(key)
            context.report({
              node: variant.node,
              messageId: 'unconstructedVariant',
              data: {
                name: `the declared ${variant.channel} variant ${variant.name}`,
                expected: UNCONSTRUCTED_EXPECTED,
                actual: UNCONSTRUCTED_ACTUAL,
                fix: UNCONSTRUCTED_FIX,
              },
            })
          }
        }
      },
    }
  },
})
