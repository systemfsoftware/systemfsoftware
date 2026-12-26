import type { CallExpression, Node, TSSignature, TSType, TSTypeReference } from 'oxc-parser'
import { propertyKeyNameOf, staticStringValue, unwrapExpression } from '../ast.js'
import type { ModuleModel } from '../model.js'
import type { Origin } from '../origin.js'
import type { Project } from '../project.js'
import { originOfTypeName } from '../type-origin.js'
import { DECISION_MAKE_PATHS, EFFECT_MACHINE, isFunctionNode, originMatches } from './decision-syntax.js'
import { isEffectExport } from './whole-answer-origins.js'

export interface DecisionShape {
  readonly list: boolean
  readonly singleVariant: boolean
  /** The tags of the decision's typed errors, or `null` when they cannot be read. */
  readonly errors: ReadonlySet<string> | null
}

const UNKNOWN: DecisionShape = { list: false, singleVariant: false, errors: null }

interface TypeShape {
  readonly list: boolean
  /** Every tag the type admits, or `null` when one of them cannot be read. */
  readonly tags: ReadonlySet<string> | null
}

const UNREADABLE: TypeShape = { list: false, tags: null }
const LIST: TypeShape = { list: true, tags: null }
const NEVER: TypeShape = { list: false, tags: new Set() }

const oneTag = (tag: string | null): TypeShape => tag === null ? UNREADABLE : { list: false, tags: new Set([tag]) }

interface Reading {
  readonly project: Project
  readonly model: ModuleModel
  readonly seen: ReadonlySet<string>
}

const literalTypeOf = (type: TSType | undefined): string | null =>
  type?.type === 'TSLiteralType' ? staticStringValue(type.literal) : null

const tagOfMembers = (members: readonly TSSignature[]): TypeShape => {
  for (const member of members) {
    if (member.type !== 'TSPropertySignature' || propertyKeyNameOf(member.key, member.computed) !== '_tag') continue
    return oneTag(literalTypeOf(member.typeAnnotation?.typeAnnotation))
  }
  return UNREADABLE
}

const unionOf = (shapes: readonly TypeShape[]): TypeShape => {
  const tags = new Set<string>()
  let readable = true
  for (const shape of shapes) {
    if (shape.tags === null) readable = false
    else for (const tag of shape.tags) tags.add(tag)
  }
  return { list: shapes.some((shape) => shape.list), tags: readable ? tags : null }
}

const TAGGED_CLASS_MAKERS = ['TaggedError', 'TaggedClass'] as const

/** `Data.TaggedError('X')<…>` names its tag in the call; `Schema.TaggedError<X>()('X', …)` in the second one. */
const tagOfSuperClass = (model: ModuleModel, call: CallExpression): TypeShape => {
  const callee = unwrapExpression(call.callee)
  const maker = callee.type === 'CallExpression' ? unwrapExpression(callee.callee) : callee
  const namespace = maker === callee ? 'Data' : 'Schema'
  const origin = model.originOfExpression(maker)
  return TAGGED_CLASS_MAKERS.some((name) => isEffectExport(origin, namespace, name))
    ? oneTag(staticStringValue(call.arguments[0]))
    : UNREADABLE
}

const shapeOfDeclaration = (reading: Reading, origin: Extract<Origin, { kind: 'declaration' }>): TypeShape => {
  const { declaration } = origin
  const key = `${origin.file}#${String(declaration.start)}`
  const loaded = reading.project.loadModel(origin.file)
  if (reading.seen.has(key) || !loaded.ok) return UNREADABLE
  if (declaration.type === 'TSInterfaceDeclaration') return tagOfMembers(declaration.body.body)
  if (declaration.type === 'TSTypeAliasDeclaration') {
    const seen = new Set(reading.seen).add(key)
    return shapeOfType({ project: reading.project, model: loaded.model, seen }, declaration.typeAnnotation)
  }
  if (declaration.type !== 'ClassDeclaration' || declaration.superClass === null) return UNREADABLE
  const parent = unwrapExpression(declaration.superClass)
  return parent.type === 'CallExpression' ? tagOfSuperClass(loaded.model, parent) : UNREADABLE
}

const tagsOfTaggedEnum = (variants: TSType | undefined): TypeShape => {
  if (variants?.type !== 'TSTypeLiteral') return UNREADABLE
  return unionOf(
    variants.members.map((member) =>
      member.type === 'TSPropertySignature' ? oneTag(propertyKeyNameOf(member.key, member.computed)) : UNREADABLE
    ),
  )
}

const GLOBAL_LISTS: ReadonlySet<string> = new Set(['Array', 'ReadonlyArray'])

const shapeOfReference = (reading: Reading, reference: TSTypeReference): TypeShape => {
  const { typeName } = reference
  const origin = originOfTypeName(reading.project, reading.model, typeName)
  if (origin.kind === 'declaration') return shapeOfDeclaration(reading, origin)
  if (origin.kind === 'missing') {
    return typeName.type === 'Identifier' && GLOBAL_LISTS.has(typeName.name) ? LIST : UNREADABLE
  }
  if (isEffectExport(origin, 'Array', 'NonEmptyReadonlyArray') || isEffectExport(origin, 'Array', 'NonEmptyArray')) {
    return LIST
  }
  return isEffectExport(origin, 'Data', 'TaggedEnum')
    ? tagsOfTaggedEnum(reference.typeArguments?.params[0])
    : UNREADABLE
}

const shapeOfType = (reading: Reading, type: TSType): TypeShape => {
  switch (type.type) {
    case 'TSNeverKeyword':
      return NEVER
    case 'TSArrayType':
    case 'TSTupleType':
      return LIST
    case 'TSParenthesizedType':
      return shapeOfType(reading, type.typeAnnotation)
    case 'TSTypeOperator':
      return shapeOfType(reading, type.typeAnnotation)
    case 'TSUnionType':
      return unionOf(type.types.map((member) => shapeOfType(reading, member)))
    case 'TSTypeLiteral':
      return tagOfMembers(type.members)
    case 'TSTypeReference':
      return shapeOfReference(reading, type)
    default:
      return UNREADABLE
  }
}

const makeCallOf = (model: ModuleModel, declaration: Node): CallExpression | null => {
  if (declaration.type !== 'VariableDeclarator' || declaration.init === null) return null
  const init = unwrapExpression(declaration.init)
  if (init.type !== 'CallExpression') return null
  return originMatches(model.originOfExpression(init.callee), EFFECT_MACHINE, DECISION_MAKE_PATHS) ? init : null
}

/** The `Result.Result<Outcome, Error>` a `decide` written inside `make` declares it returns. */
const decideReturnOf = (project: Project, model: ModuleModel, call: CallExpression): TSTypeReference | null => {
  const argument = call.arguments[0]
  if (argument === undefined || argument.type === 'SpreadElement') return null
  const options = unwrapExpression(argument)
  if (options.type !== 'ObjectExpression') return null
  for (const property of options.properties) {
    if (property.type !== 'Property' || propertyKeyNameOf(property.key, property.computed) !== 'decide') continue
    const returned = isFunctionNode(property.value) ? property.value.returnType?.typeAnnotation : undefined
    return returned?.type === 'TSTypeReference' &&
        isEffectExport(originOfTypeName(project, model, returned.typeName), 'Result', 'Result')
      ? returned
      : null
  }
  return null
}

export const readDecisionShape = (project: Project, origin: Origin): DecisionShape => {
  if (origin.kind !== 'declaration') return UNKNOWN
  const loaded = project.loadModel(origin.file)
  if (!loaded.ok) return UNKNOWN
  const { model } = loaded
  const call = makeCallOf(model, origin.declaration)
  if (call === null) return UNKNOWN
  const [decision, error] = call.typeArguments?.params.slice(1) ??
    decideReturnOf(project, model, call)?.typeArguments?.params ?? []
  if (decision === undefined) return UNKNOWN
  const reading: Reading = { project, model, seen: new Set() }
  const { list, tags } = shapeOfType(reading, decision)
  return {
    list,
    singleVariant: !list && tags?.size === 1,
    errors: (error === undefined ? NEVER : shapeOfType(reading, error)).tags,
  }
}
